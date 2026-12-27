import { Asset, Operation, rpc, StrKey, xdr } from "@stellar/stellar-sdk";
import type { AssembledTransaction, SignAuthEntry } from "@stellar/stellar-sdk/contract";
import { Client } from "../generated/client";
import { explain, UserError } from "./errors";
import { hashOf, parseTable, TableError, type TableFile, toAsset, toJson } from "./file";
import {
  clientOptions,
  contractId,
  type Source,
  server,
  signerOf,
  submit,
  unconfirmed,
} from "./network";
import { buildTable, type Row } from "./table";

/** The network limits event size, which allows 66 rows. This leaves room for long asset codes. */
export const BATCH = 60;

/** One asset of a repayment: its contract address, and the rows of its published table. */
export type Pool = { asset: string; rows: Row[] };

export type Delivery = { hash?: string; paid: bigint; skipped: { row: number; code: number }[] };

const toContract = (row: Row, index: number) => ({
  index,
  claimant: row.claimant,
  pay_to: row.payTo,
  owed: row.owed,
  prior: row.prior,
  catch_up: row.catchUp,
});

export const toPools = (table: TableFile): Pool[] =>
  table.assets.map(({ asset, rows }) => ({ asset: contractId(toAsset(asset)), rows }));

const toImport = ({ asset, rows }: Pool) => {
  const { table, proof } = buildTable(rows);
  return {
    asset,
    table: { root: table.root, depth: table.depth, owed: table.owed, catch_up: table.catchUp },
    sample: toContract(rows[0] as Row, 0),
    proof: proof(0),
  };
};

export const connect = (contractId: string, source?: Source) =>
  new Client({ ...clientOptions(source), contractId });

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * Proves that a repayment from someone else is what it says, before anyone signs for it. A
 * contract with other code could ask the wallet to approve sending the person's own tokens away.
 */
export async function checkRepayment(contract: string, tableText: string, wasm: Uint8Array) {
  await checkCode(contract, wasm);
  const client = connect(contract);
  return { client, ...(await checkTable(client, tableText)) };
}

/** Refuses a contract that does not run the expected code. */
export async function checkCode(contract: string, wasm: Uint8Array) {
  if (!StrKey.isValidContract(contract)) {
    throw new TableError(`"${contract}" is not a contract address. It starts with C.`);
  }
  const code = await server.getContractWasmByContractId(contract).catch((error: unknown) => {
    // Only the network's own answer that this is not such a contract says something about the code.
    const { code } = error as { code?: unknown };
    if (code === 404 || code === 400) return new Uint8Array();
    throw explain(error);
  });
  if (!same(code, wasm)) {
    throw new TableError(
      "This contract does not run the Second Round code. Do not sign anything for it.",
    );
  }
}

/**
 * Refuses a table file that is not the contract's. The lead gives the hash, the assets and the
 * roots separately, so a matching hash does not prove that the file agrees with the other two.
 */
export async function checkTable(client: Client, tableText: string) {
  const table = parseTable(tableText);
  if (table.network !== "testnet") throw new TableError("Only testnet tables can be repaid here.");
  const config = read(await client.config());
  if (!same(config.file_hash, hashOf(tableText))) {
    throw new TableError("This is not the table file that the contract was given.");
  }
  if (`${config.assets}` !== `${toPools(table).map(({ asset }) => asset)}`) {
    throw new TableError(
      "The contract repays other assets than this file lists. Ask the recovery team why.",
    );
  }
  await Promise.all(
    toPools(table).map(async ({ asset, rows }) => {
      const { table: ours } = buildTable(rows);
      const [theirs] = read(await client.asset({ asset }));
      if (
        !same(theirs.root, ours.root) ||
        theirs.owed !== ours.owed ||
        theirs.catch_up !== ours.catchUp
      ) {
        throw new TableError(
          "The contract was given other rows than this file has. Ask the recovery team why.",
        );
      }
    }),
  );
  return { config, table };
}

/** What the contract stores about a table file. */
export const commitment = (table: TableFile) => ({
  file_hash: hashOf(toJson(table)),
  imports: toPools(table).map(toImport),
});

/** Puts the code on the network, unless it is there already, and returns its hash. */
async function upload(source: Source, wasm: Uint8Array): Promise<Uint8Array> {
  const hash = hashOf(wasm);
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }));
  const { entries, latestLedger } = await server.getLedgerEntries(key);
  if ((entries[0]?.liveUntilLedgerSeq ?? 0) <= latestLedger) {
    await submit(source, [Operation.uploadContractWasm({ wasm })]);
  }
  return hash;
}

/** Publishes a table. Deposits are refused until `notice` seconds have passed. */
export async function create(
  lead: Source,
  table: TableFile,
  wasm: Uint8Array,
  terms: { returnTo: string; notice: bigint; budgetPeriod: bigint },
): Promise<{ client: Client; hash: string }> {
  // An issuer that receives its own token destroys it.
  if (table.assets.some(({ asset }) => asset.split(":")[1] === terms.returnTo)) {
    throw new TableError("The return address issues one of the tokens. Choose another address.");
  }
  const wasmHash = await upload(lead, wasm);
  const { hash, result } = await send(
    Client.deploy(
      {
        setup: {
          lead: signerOf(lead).address,
          return_to: terms.returnTo,
          xlm: contractId(Asset.native()),
          notice: terms.notice,
          budget_period: terms.budgetPeriod,
        },
        ...commitment(table),
      },
      { ...clientOptions(lead), wasmHash },
    ),
  );
  return { client: result, hash };
}

/** Reads a simulated result. A refusal is thrown, not returned. */
export function read<T>(tx: AssembledTransaction<T>): T {
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
    throw explain(new Error(tx.simulation.error));
  }
  return tx.result;
}

/** Sends one contract call and pays its network fee. */
export type Payer = (
  call: ReturnType<typeof Operation.invokeHostFunction>,
) => Promise<{ hash: string; value?: xdr.ScVal }>;

/** Sends a call from the client's own account, or lets `payer` send it. */
export async function send<T>(
  pending: Promise<AssembledTransaction<T>>,
  payer?: Payer,
): Promise<{ hash: string; result: T }> {
  let tx: AssembledTransaction<T> | undefined;
  try {
    tx = await pending;
    read(tx);
    if (payer) {
      const call = tx.built?.operations[0];
      if (call?.type !== "invokeHostFunction") throw new Error("This is not a contract call");
      const { hash, value } = await payer(Operation.invokeHostFunction(call));
      return { hash, result: tx.options.parseResultXdr(value as xdr.ScVal) };
    }
    const sent = await tx.signAndSend();
    return { hash: sent.sendTransactionResponse?.hash ?? "", result: sent.result };
  } catch (error) {
    throw explain(tx?.signed ? unconfirmed(error, tx.signed.hash().toHex()) : error);
  }
}

/**
 * How someone signs one call. An account signs a hash. A contract that is an account, such as
 * one that a passkey controls, checks its own kind of proof, so it is given the whole entry.
 */
export type Signs = SignAuthEntry | { authorize(entry: string): Promise<string> };

/** Sends a call that `address` must sign, but that someone else may send and pay for. */
export async function sendSigned<T>(
  pending: Promise<AssembledTransaction<T>>,
  address: string,
  signs: Signs,
  payer?: Payer,
): Promise<{ hash: string; result: T }> {
  try {
    const tx = await pending;
    read(tx);
    await tx.signAuthEntries(
      typeof signs === "function"
        ? { address, signAuthEntry: signs }
        : {
            address,
            authorizeEntry: async (entry) =>
              xdr.SorobanAuthorizationEntry.fromXDR(
                await signs.authorize(entry.toXDR("base64")),
                "base64",
              ),
          },
    );
    await tx.simulate(); // The signature changes what the transaction costs.
    return await send(Promise.resolve(tx), payer);
  } catch (error) {
    throw explain(error);
  }
}

/** Pays the given rows, 60 at a time. People who cannot receive are reported, not paid. */
export async function deliver(
  client: Client,
  pool: Pool,
  indexes = pool.rows.map((_, i) => i),
  payer?: Payer,
): Promise<Delivery[]> {
  const { proof } = buildTable(pool.rows);
  const done: Delivery[] = [];
  for (let start = 0; start < indexes.length; start += BATCH) {
    const batch = indexes.slice(start, start + BATCH);
    done.push(await deliverBatch(client, pool, proof, batch, payer));
  }
  return done;
}

const toSkips = (delivery: { skipped: [number, number][] }) =>
  delivery.skipped.map(([row, code]) => ({ row, code }));

async function deliverBatch(
  client: Client,
  { asset, rows }: Pool,
  proof: (index: number) => Uint8Array,
  batch: number[],
  payer?: Payer,
): Promise<Delivery> {
  const call = (indexes: number[]) =>
    client.deliver({
      asset,
      rows: indexes.map((i) => toContract(rows[i] as Row, i)),
      proofs: Uint8Array.from(indexes.flatMap((i) => [...proof(i)])),
    });

  for (let tries = 1; ; tries++) {
    const trial = read(await call(batch));
    const skipped = toSkips(trial);
    if (trial.paid === 0n) return { paid: 0n, skipped };
    const payable = batch.filter((i) => !skipped.some(({ row }) => row === i));
    try {
      const { hash, result } = await send(call(payable), payer);
      // Something may have changed since the simulation, so the real result counts too.
      return { hash, paid: result.paid, skipped: [...skipped, ...toSkips(result)] };
    } catch (error) {
      // A payee who adds a trustline after the simulation changes what the batch touches, and
      // the network then refuses all of it. Nothing was paid, so start again.
      if (error instanceof UserError || tries === 3) throw error;
    }
  }
}

/** One signature from `payTo` opens what is missing and collects every row of theirs. */
export async function claim(
  client: Client,
  pools: Pool[],
  payTo: string,
  signAuthEntry: SignAuthEntry,
  maxXlm: bigint,
  payer?: Payer,
): Promise<{ hash: string; xlm: bigint }> {
  const claims = pools.flatMap(({ asset, rows }) => {
    const { proof } = buildTable(rows);
    return rows.flatMap((row, i) =>
      row.payTo === payTo ? [{ asset, row: toContract(row, i), proof: proof(i) }] : [],
    );
  });
  const call = client.claim({ pay_to: payTo, claims, max_xlm: maxXlm });
  const { hash, result } = await sendSigned(call, payTo, signAuthEntry, payer);
  return { hash, xlm: result };
}

/** One claim: the assets in it, and either the transaction or the reason it was refused. */
export type Claimed = { assets: string[] } & (
  | { hash: string; xlm: bigint }
  | { refused: UserError }
);

/**
 * Claims everything at once. One refused asset undoes the whole claim, so if that happens each
 * asset is claimed by itself, with one signature each.
 */
export async function claimAll(
  client: Client,
  pools: Pool[],
  payTo: string,
  signAuthEntry: SignAuthEntry,
  maxXlm: bigint,
  payer?: Payer,
): Promise<Claimed[]> {
  const theirs = pools.filter(({ rows }) => rows.some((row) => row.payTo === payTo));
  const collect = async (some: Pool[]): Promise<Claimed> => ({
    assets: some.map(({ asset }) => asset),
    ...(await claim(client, some, payTo, signAuthEntry, maxXlm, payer)),
  });
  try {
    return [await collect(theirs)];
  } catch (error) {
    if (!(error instanceof UserError && error.code === "TokenRefused") || theirs.length < 2) {
      throw error;
    }
  }
  const claims: Claimed[] = [];
  for (const pool of theirs) {
    claims.push(
      await collect([pool]).catch((error: unknown) => {
        if (!(error instanceof UserError)) throw error;
        return { assets: [pool.asset], refused: error };
      }),
    );
  }
  return claims;
}

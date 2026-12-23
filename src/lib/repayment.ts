import { Asset, type Keypair, Operation, rpc, scValToNative } from "@stellar/stellar-sdk";
import type { AssembledTransaction, SignAuthEntry } from "@stellar/stellar-sdk/contract";
import { Client } from "../generated/client";
import { explain, UserError } from "./errors";
import { hashOf, type TableFile, toAsset, toJson } from "./file";
import { clientOptions, contractId, submit } from "./network";
import { buildTable, type Row } from "./table";

/** The network limits event size, which allows 66 rows. This leaves room for long asset codes. */
const BATCH = 60;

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

export const connect = (contractId: string, source?: Keypair) =>
  new Client({ ...clientOptions(source), contractId });

/** What the contract stores about a table file. */
export const commitment = (table: TableFile) => ({
  file_hash: hashOf(toJson(table)),
  imports: toPools(table).map(toImport),
});

/** Publishes a table. Deposits are refused until `notice` seconds have passed. */
export async function create(
  lead: Keypair,
  table: TableFile,
  wasm: Uint8Array,
  terms: { returnTo: string; notice: bigint; budgetPeriod: bigint },
): Promise<{ client: Client; hash: string }> {
  const upload = await submit(lead, [Operation.uploadContractWasm({ wasm })]);
  const { hash, result } = await send(
    Client.deploy(
      {
        setup: {
          lead: lead.publicKey(),
          return_to: terms.returnTo,
          xlm: contractId(Asset.native()),
          notice: terms.notice,
          budget_period: terms.budgetPeriod,
        },
        ...commitment(table),
      },
      { ...clientOptions(lead), wasmHash: scValToNative(upload.value as never) as Uint8Array },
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

export async function send<T>(
  pending: Promise<AssembledTransaction<T>>,
): Promise<{ hash: string; result: T }> {
  try {
    const tx = await pending;
    read(tx);
    const sent = await tx.signAndSend();
    return { hash: sent.sendTransactionResponse?.hash ?? "", result: sent.result };
  } catch (error) {
    throw explain(error);
  }
}

/** Pays the given rows, 60 at a time. People who cannot receive are reported, not paid. */
export async function deliver(
  client: Client,
  pool: Pool,
  indexes = pool.rows.map((_, i) => i),
): Promise<Delivery[]> {
  const { proof } = buildTable(pool.rows);
  const done: Delivery[] = [];
  for (let start = 0; start < indexes.length; start += BATCH) {
    const batch = indexes.slice(start, start + BATCH);
    done.push(await deliverBatch(client, pool, proof, batch));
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
      const { hash, result } = await send(call(payable));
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
): Promise<{ hash: string; xlm: bigint }> {
  const claims = pools.flatMap(({ asset, rows }) => {
    const { proof } = buildTable(rows);
    return rows.flatMap((row, i) =>
      row.payTo === payTo ? [{ asset, row: toContract(row, i), proof: proof(i) }] : [],
    );
  });
  try {
    const tx = await client.claim({ pay_to: payTo, claims, max_xlm: maxXlm });
    read(tx);
    await tx.signAuthEntries({ address: payTo, signAuthEntry });
    await tx.simulate(); // The signature changes what the transaction costs.
    const { hash, result } = await send(Promise.resolve(tx));
    return { hash, xlm: result };
  } catch (error) {
    throw explain(error);
  }
}

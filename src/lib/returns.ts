import {
  Address,
  Asset,
  hash,
  Keypair,
  nativeToScVal,
  Operation,
  StrKey,
  scValToNative,
} from "@stellar/stellar-sdk";
import { toUnits } from "./amount";
import { UserError } from "./errors";
import { TableError, type TableFile, toAsset } from "./file";
import { type Transfer, transfersAt } from "./history";
import { contractId, horizon, server, submit } from "./network";
import { connect, type Payer, send } from "./repayment";
import { due } from "./rule";
import { readPools } from "./state";

/**
 * The number that marks money from one source, such as an exchange or a bridge. It comes from the
 * source's name, so nobody has to keep a list, and the ledger shows the number but not the name.
 */
export function sourceId(name: string): bigint {
  const digest = new Uint8Array(hash(new TextEncoder().encode(name.trim().toLowerCase())));
  return new DataView(digest.buffer).getBigUint64(0);
}

/** An address of the repayment that only this source is given. It starts with W. */
export function returnAddress(contract: string, name: string): string {
  if (!StrKey.isValidContract(contract)) {
    throw new TableError(`"${contract}" is not a contract address. It starts with C.`);
  }
  if (!name.trim()) throw new TableError("Say who the money comes from.");
  const bytes = new Uint8Array(40);
  bytes.set(StrKey.decodeContract(contract));
  new DataView(bytes.buffer).setBigUint64(32, sourceId(name));
  return StrKey.encodeMuxedContract(bytes);
}

/** Sends test XLM back from a new account, as an exchange or a finder would. */
export async function sendTestXlm(contract: string, name: string, xlm: string): Promise<string> {
  const sender = Keypair.random();
  await server.fundAddress(sender.publicKey());
  const { hash } = await submit(sender, [
    Operation.invokeContractFunction({
      contract: contractId(Asset.native()),
      function: "transfer",
      args: [
        new Address(sender.publicKey()).toScVal(),
        new Address(returnAddress(contract, name)).toScVal(),
        nativeToScVal(toUnits(xlm), { type: "i128" }),
      ],
    }),
  ]);
  return hash;
}

/** Adds tokens that were sent straight to the contract, which it does not notice by itself. */
export async function countArrived(
  contract: string,
  table: TableFile,
  payer: Payer,
): Promise<{ asset: string; hash: string; amount: bigint }[]> {
  const client = connect(contract);
  const counted: { asset: string; hash: string; amount: bigint }[] = [];
  for (const asset of new Set([...table.assets.map((one) => one.asset), "native"])) {
    try {
      const call = client.count({ asset: contractId(toAsset(asset)) });
      const { hash, result } = await send(call, payer);
      counted.push({ asset, hash, amount: result });
    } catch (error) {
      if (!(error instanceof UserError && error.code === "NothingToTake")) throw error;
    }
  }
  return counted;
}

export type Receipt = Pick<Transfer, "asset" | "amount" | "from" | "at" | "source"> & {
  /**
   * "counted": it belongs to the people in the table. "budget": it helps them open accounts.
   * "arrived": the contract holds it but has not counted it yet. "old": the network no longer
   * says when it was counted.
   */
  state: "counted" | "budget" | "arrived" | "old";
  /** Whether other money was counted at the same moment. */
  together?: boolean;
  /** What this money added to each person's share, largest first. */
  shares: { payTo: string; amount: bigint }[];
};

/** Follows one transfer into a repayment: whether it was counted, and whose share it raised. */
export async function readReceipt(
  contract: string,
  table: TableFile,
  transaction: string,
): Promise<Receipt[]> {
  if (!/^[0-9a-f]{64}$/.test(transaction)) {
    throw new TableError("This is not a transaction hash. It has 64 letters and digits.");
  }
  const [transfers, { ledger }] = await Promise.all([
    transfersAt(transaction, contract),
    horizon<{ ledger: number }>(`/transactions/${transaction}`),
  ]);
  const arrived = transfers.filter(({ to }) => to === contract);
  if (!arrived.length) throw new TableError("This transaction sent nothing to this repayment.");

  const [pools, counts] = await Promise.all([
    readPools(contract, table),
    readCounts(contract, ledger),
  ]);
  return arrived.map(({ asset, amount, from, at, source }): Receipt => {
    const about = { asset, amount, from, at, ...(source !== undefined && { source }), shares: [] };
    const which = table.assets.findIndex((debts) => debts.asset === asset);
    const [debts, pool] = [table.assets[which], pools[which]];
    if (!debts || !pool) {
      if (asset !== "native") throw new TableError("This token is not repaid here.");
      return { ...about, state: "budget" };
    }
    if (!counts) return { ...about, state: "old" };
    const later = counts.filter((one) => one.asset === contractId(toAsset(asset)));
    const [first] = later;
    if (!first) return { ...about, state: "arrived" };
    const before = pool.counted - later.reduce((sum, one) => sum + one.amount, 0n);
    // Transfers that were counted at the same moment have no order, so each is read as if it came
    // first. The contract takes no more than is still owed.
    let taken = amount;
    if (first.amount < taken) taken = first.amount;
    const shares = debts.rows
      .map((row) => ({
        payTo: row.payTo,
        amount: due(pool, row, before + taken) - due(pool, row, before),
      }))
      .filter((one) => one.amount > 0n)
      .sort((a, b) => (a.amount < b.amount ? 1 : -1));
    return { ...about, state: "counted", together: first.amount > amount, shares };
  });
}

/** Everything the contract counted since a ledger, oldest first. Undefined if that is too old. */
async function readCounts(contract: string, since: number) {
  const { oldestLedger } = await server.getHealth();
  if (since < oldestLedger) return undefined;
  const filters = [{ type: "contract" as const, contractIds: [contract] }];
  let page = await server.getEvents({ filters, startLedger: since, limit: 1000 });
  const events = [...page.events];
  // The network looks at a limited number of ledgers for each question.
  for (let last = ""; page.cursor && page.cursor !== last; ) {
    last = page.cursor;
    page = await server.getEvents({ filters, cursor: last, limit: 1000 });
    events.push(...page.events);
  }
  return events.flatMap(({ topic, value }) => {
    const [name, asset] = topic.map((one) => scValToNative(one) as string);
    if (name !== "counted" || !asset) return [];
    const { amount } = scValToNative(value) as { amount: bigint };
    return [{ asset: `${Address.fromString(asset)}`, amount }];
  });
}

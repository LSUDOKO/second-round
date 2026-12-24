import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { type Accounts, readAccounts } from "./accounts";
import { UserError } from "./errors";
import type { TableFile } from "./file";
import { inBatches, server } from "./network";
import { type Block, blockedBy } from "./receive";
import { connect, deliver, type Payer, type Pool, read, toPools } from "./repayment";
import { due } from "./rule";

export type PoolState = {
  /** Everything owed when the table was published, and the part that goes to skipped people. */
  owed: bigint;
  catchUp: bigint;
  /** Money that came back, and how much of it the contract has sent on. */
  counted: bigint;
  delivered: bigint;
  /** What each row was paid, in table order. */
  paid: bigint[];
};

/** A row that money is waiting for. Without a `block`, anyone can send it now. */
export type Waiting = { row: number; claimant: string; payTo: string; due: bigint; block?: Block };

/** Where the contract keeps what each row was paid. */
export const paidKeys = (contract: string, { asset, rows }: Pool) =>
  rows.map((_, row) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contract).toScAddress(),
        durability: xdr.ContractDataDurability.persistent,
        key: xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol("Paid"),
          new Address(asset).toScVal(),
          xdr.ScVal.scvU32(row),
        ]),
      }),
    ),
  );

/**
 * Reads what every row was paid, straight from the ledger's state. A row that was never paid has
 * no record, but neither has one that the network archived, so the total must agree.
 */
export async function readPools(contract: string, table: TableFile): Promise<PoolState[]> {
  const client = connect(contract);
  return Promise.all(
    toPools(table).map(async (pool) => {
      const { asset } = pool;
      const keys = paidKeys(contract, pool);
      const [totals, entries] = await Promise.all([
        client.asset({ asset }),
        inBatches(keys, (some) => server.getLedgerEntries(...some)),
      ]);
      const [{ owed, catch_up: catchUp }, { counted, delivered }] = read(totals);
      const found = new Map(
        entries
          .flatMap((answer) => answer.entries)
          .map(({ key, val }) => [key.toXDR("base64"), val]),
      );
      const paid = keys.map((key) => {
        const entry = found.get(key.toXDR("base64"));
        return entry?.type === "contractData"
          ? BigInt(scValToNative(entry.contractData.val) as bigint)
          : 0n;
      });
      if (paid.reduce((sum, one) => sum + one, 0n) !== delivered) throw new UserError("Archived");
      return { owed, catchUp, counted, delivered, paid };
    }),
  );
}

/** Everyone whose money is here but has not reached them, for one asset of the table. */
export function findWaiting(
  debts: TableFile["assets"][number],
  pool: Pick<PoolState, "owed" | "catchUp" | "counted" | "paid">,
  payees: Accounts["payees"],
): Waiting[] {
  return debts.rows.flatMap((row, i) => {
    const amount = due(pool, row, pool.counted) - (pool.paid[i] ?? 0n);
    if (amount <= 0n) return [];
    const { claimant, payTo } = row;
    const block = blockedBy(payTo, debts.asset, amount, payees.get(payTo));
    return [{ row: i, claimant, payTo, due: amount, ...(block && { block }) }];
  });
}

/** What a repayment holds, and who is waiting for it, one entry for each asset. */
export async function readState(contract: string, table: TableFile) {
  const [pools, { payees }] = await Promise.all([readPools(contract, table), readAccounts(table)]);
  return table.assets.map((debts, i) => {
    const pool = pools[i] as PoolState;
    return { ...pool, waiting: findWaiting(debts, pool, payees) };
  });
}

/**
 * Sends everyone who can receive it what is waiting for them, up to `most` people for each asset.
 * It keeps no record of its own: the contract knows who was paid, so running it again is safe.
 */
export async function sendWaiting(
  contract: string,
  table: TableFile,
  payer: Payer,
  most = Number.POSITIVE_INFINITY,
): Promise<{ asset: string; hash: string; paid: bigint }[]> {
  const pools = toPools(table);
  const sent: { asset: string; hash: string; paid: bigint }[] = [];
  for (const [i, { waiting }] of (await readState(contract, table)).entries()) {
    const ready = waiting.filter(({ block }) => !block).map(({ row }) => row);
    if (!ready.length) continue;
    const pool = pools[i] as Pool;
    const done = await deliver(connect(contract), pool, ready.slice(0, most), payer);
    for (const { hash, paid } of done) {
      if (hash) sent.push({ asset: table.assets[i]?.asset ?? "", hash, paid });
    }
  }
  return sent;
}

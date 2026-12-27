import { type Accounts, readAccounts } from "../src/lib/accounts";
import { fromUnits } from "../src/lib/amount";
import { SITE_URL } from "../src/lib/endpoints";
import { hashOf, type TableFile } from "../src/lib/file";
import { blockedBy } from "../src/lib/receive";
import { checkRepayment } from "../src/lib/repayment";
import { due } from "../src/lib/rule";
import { type PoolState, readPools } from "../src/lib/state";

type Config = { lead: unknown; locks_at: bigint; cancelled: boolean };

/** What a wallet or an explorer needs to show a repayment. Amounts are decimal strings. */
export function toStatus(
  contract: string,
  text: string,
  table: TableFile,
  config: Config,
  pools: PoolState[],
  now = new Date(),
) {
  const locksAt = new Date(Number(config.locks_at) * 1000);
  const hash = hashOf(text).toHex();
  return {
    contract,
    network: "testnet",
    name: table.name,
    state: config.cancelled ? "cancelled" : locksAt > now ? "notice" : "locked",
    locksAt: locksAt.toISOString(),
    lead: `${config.lead}`,
    tableHash: hash,
    table: `${SITE_URL}/api/tables/${hash}`,
    page: `${SITE_URL}/repayment/?contract=${contract}`,
    claim: `${SITE_URL}/claim/?contract=${contract}`,
    assets: table.assets.map(({ asset, rows }, i) => {
      const pool = pools[i] as PoolState;
      return {
        asset,
        owed: fromUnits(pool.owed),
        cameBack: fromUnits(pool.counted),
        paidOut: fromUnits(pool.delivered),
        people: rows.length,
        /** Rows whose money is in the contract and has not reached them. */
        waiting: rows.filter((row, r) => due(pool, row, pool.counted) > (pool.paid[r] ?? 0n))
          .length,
      };
    }),
    readAt: now.toISOString(),
  };
}
export type Status = ReturnType<typeof toStatus>;

/** Checks the code and the table first, like every page does, then reads what was paid. */
export async function readStatus(contract: string, text: string, wasm: Uint8Array) {
  const { config, table } = await checkRepayment(contract, text, wasm);
  const pools = await readPools(contract, table);
  return { status: toStatus(contract, text, table, config, pools), table, pools };
}
export type Reading = Awaited<ReturnType<typeof readStatus>>;

/** The rows of one repayment that name an address, as the person or as where their money goes. */
export function toStanding(
  { status, table, pools }: Reading,
  address: string,
  payees: Accounts["payees"],
) {
  const rows = table.assets.flatMap(({ asset, rows }, i) => {
    const pool = pools[i] as PoolState;
    return rows.flatMap((row, r) => {
      if (row.claimant !== address && row.payTo !== address) return [];
      const paid = pool.paid[r] ?? 0n;
      const waiting = due(pool, row, pool.counted) - paid;
      return [
        {
          asset,
          claimant: row.claimant,
          payTo: row.payTo,
          owed: fromUnits(row.owed),
          paidBefore: fromUnits(row.prior),
          paid: fromUnits(paid),
          waiting: fromUnits(waiting > 0n ? waiting : 0n),
          /** Why the token would refuse the payment now. Without it, anyone can send it. */
          blockedBy:
            waiting > 0n
              ? (blockedBy(row.payTo, asset, waiting, payees.get(row.payTo)) ?? null)
              : null,
        },
      ];
    });
  });
  const { contract, name, state, page, claim } = status;
  return { contract, name, state, page, claim, rows };
}

/** Everything the shared repayments hold for one address. */
export async function readStanding(readings: Reading[], address: string) {
  const mine = readings.filter(({ table }) =>
    table.assets.some(({ rows }) =>
      rows.some((row) => row.claimant === address || row.payTo === address),
    ),
  );
  // Only the accounts that these rows pay to, in one call.
  const assets = mine.flatMap(({ table }) =>
    table.assets.map(({ asset, rows }) => ({
      asset,
      rows: rows.filter((row) => row.claimant === address || row.payTo === address),
    })),
  );
  const { payees } = await readAccounts({ network: "testnet", assets } as TableFile);
  return {
    address,
    network: "testnet",
    repayments: mine.map((reading) => toStanding(reading, address, payees)),
    readAt: new Date().toISOString(),
  };
}

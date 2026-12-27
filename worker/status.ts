import { fromUnits } from "../src/lib/amount";
import { SITE_URL } from "../src/lib/endpoints";
import { hashOf, type TableFile } from "../src/lib/file";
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
  return toStatus(contract, text, table, config, await readPools(contract, table));
}

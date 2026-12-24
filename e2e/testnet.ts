import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test as base, expect } from "@playwright/test";
import saved from "../deployments/testnet-table.json";
import type { Balance } from "../src/comet/unclaimed";
import type { Account } from "../src/lib/receive";
import { contractReads } from "../web/reads";

export { expect };

const [pool] = saved.assets;
if (!pool) throw new Error("The saved table is empty");
export const [ANA, BEN, CAM, DEE] = pool.rows.map((row) => row.claimant) as [
  string,
  string,
  string,
  string,
];

/** An account that can hold MOCK. */
export const ACCOUNT: Account = {
  balances: [
    {
      asset_code: "MOCK",
      asset_issuer: pool.asset.split(":")[1],
      balance: "0.0000000",
      limit: "922337203685.4775807",
      is_authorized: true,
    },
  ],
};

/** What the stand-in network answers. Amounts are in whole MOCK. */
type Network = {
  counted: number;
  paid: number[];
  accounts: Record<string, Account>;
  /** Claimable balances on the main network, from the payer of the Comet payout. */
  unclaimed: Balance[];
  /** What an account on the main network did, newest first. */
  operations: object[];
  down: boolean;
};

const units = (whole: number) => ({ i64: `${whole}0000000` });
const symbol = (key: string, val: object) => ({ key: { symbol: key }, val });

/**
 * Answers for testnet, in the form the real network uses, so these tests need no network. Any
 * other request to the outside fails the test.
 */
export const test = base.extend<{ network: Network }>({
  network: [
    async ({ page }, use) => {
      const network: Network = {
        counted: 200,
        paid: [30, 30, 70, 70],
        accounts: { [ANA]: ACCOUNT, [BEN]: ACCOUNT, [CAM]: ACCOUNT, [DEE]: ACCOUNT },
        unclaimed: [],
        operations: [],
        down: false,
      };
      const file = await readFile("deployments/testnet-table.json");
      const hash = createHash("sha256").update(file).digest("hex");
      const { config, assets } = await contractReads();
      const read = (transaction: string) => {
        if (transaction === config) {
          return {
            map: [
              symbol("locks_at", { u64: "1798052568" }),
              symbol("cancelled", { bool: false }),
              symbol("file_hash", { bytes: hash }),
            ],
          };
        }
        if (transaction === assets[0]?.asset) {
          const state = [
            symbol("counted", units(network.counted)),
            symbol("delivered", units(network.paid.reduce((sum, paid) => sum + paid, 0))),
          ];
          return { vec: [{ map: [] }, { map: state }] };
        }
        return units(network.paid[assets[0]?.paid.indexOf(transaction) ?? -1] ?? Number.NaN);
      };

      const surprises: string[] = [];
      await page.route(/^https:/, async (route) => {
        const url = new URL(route.request().url());
        const id = /^\/accounts\/(\w+)$/.exec(url.pathname)?.[1];
        if (network.down) return route.abort();
        const call = url.host.includes("soroban") ? route.request().postDataJSON() : undefined;
        if (call?.method === "getLedgerEntries") {
          // A ledger with nothing in it: no account and no trustline exists.
          return route.fulfill({
            json: { jsonrpc: "2.0", id: call.id, result: { entries: [], latestLedger: 1 } },
          });
        }
        if (url.host === "soroban-testnet.stellar.org") {
          const returnValueJson = read(call.params.transaction);
          return route.fulfill({ json: { result: { results: [{ returnValueJson }] } } });
        }
        if (url.host === "horizon-testnet.stellar.org" && id) {
          const account = network.accounts[id];
          return route.fulfill(account ? { json: account } : { status: 404, json: {} });
        }
        if (/^https:\/\/horizon\.stellar\.org\/accounts\/\w+\/operations/.test(url.href)) {
          const next = { href: "https://horizon.stellar.org/accounts/G/operations?cursor=end" };
          const records = url.searchParams.get("cursor") ? [] : network.operations;
          return route.fulfill({ json: { _embedded: { records }, _links: { next } } });
        }
        if (url.href.startsWith("https://horizon.stellar.org/claimable_balances?sponsor=")) {
          const next = {
            href: "https://horizon.stellar.org/claimable_balances?sponsor=&cursor=end",
          };
          const records = url.searchParams.get("cursor") ? [] : network.unclaimed;
          return route.fulfill({ json: { _embedded: { records }, _links: { next } } });
        }
        surprises.push(url.href);
        return route.abort();
      });
      await use(network);
      expect(surprises, "requests to somewhere unexpected").toEqual([]);
    },
    { auto: true },
  ],
});

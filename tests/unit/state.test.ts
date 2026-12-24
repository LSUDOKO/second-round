import { expect, test } from "bun:test";
import type { Account } from "../../src/lib/receive";
import { findWaiting } from "../../src/lib/state";

const asset = "MOCK:GISSUER";
const row = (payTo: string) => ({ claimant: payTo, payTo, owed: 100n, prior: 0n, catchUp: 0n });
const holder: Account = {
  balances: [{ asset_code: "MOCK", asset_issuer: "GISSUER", balance: "0", limit: "1000" }],
};

test("the list has everyone whose money is here, and says what stops it", () => {
  const debts = {
    asset,
    roundOne: { paid: 0n, of: 1n },
    rows: [row("GPAID"), row("GREADY"), row("GNEW"), row("CPOOL")],
  };
  const pool = { owed: 400n, catchUp: 0n, counted: 200n, paid: [50n, 20n, 0n, 0n] };
  const payees = new Map([
    ["GPAID", holder],
    ["GREADY", holder],
  ]);
  expect(findWaiting(debts, pool, payees)).toEqual([
    { row: 1, claimant: "GREADY", payTo: "GREADY", due: 30n },
    { row: 2, claimant: "GNEW", payTo: "GNEW", due: 50n, block: "no account" },
    { row: 3, claimant: "CPOOL", payTo: "CPOOL", due: 50n },
  ]);
  expect(findWaiting(debts, { ...pool, counted: 0n, paid: [] }, payees)).toEqual([]);
});

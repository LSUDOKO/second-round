import { expect, test } from "bun:test";
import { ASSETS, PAYER } from "../../src/comet/incident";
import { type Balance, toUnclaimed } from "../../src/comet/unclaimed";

const balance = (change: Partial<Balance> = {}): Balance => ({
  id: "00",
  asset: ASSETS.usdc.name,
  amount: "2789.3590319",
  claimants: [
    { destination: "GVICTIM", predicate: { unconditional: true } },
    { destination: PAYER, predicate: { not: { abs_before_epoch: "1808501203" } } },
  ],
  ...change,
});

test("who a balance is for, and when the payer may take it back", () => {
  expect(toUnclaimed([balance()])).toEqual([
    {
      id: "00",
      asset: ASSETS.usdc.name,
      to: "GVICTIM",
      amount: 27_893_590_319n,
      takeBackFrom: new Date("2027-04-23T17:26:43Z"),
    },
  ]);
});

test("the payer's other balances are not part of the payout", () => {
  expect(toUnclaimed([balance({ asset: "EURC:GDHU" })])).toEqual([]);
  const own = [{ destination: PAYER, predicate: { unconditional: true as const } }];
  expect(toUnclaimed([balance({ claimants: own })])).toEqual([]);
});

test("a condition of another kind gives no date, instead of a wrong one", () => {
  const [victim] = balance().claimants;
  const claimants = [victim, { destination: PAYER, predicate: {} }] as Balance["claimants"];
  expect(toUnclaimed([balance({ claimants })])[0]?.takeBackFrom).toBeUndefined();
});

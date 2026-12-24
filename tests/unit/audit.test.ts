import { expect, test } from "bun:test";
import { wrongTotals } from "../../src/lib/audit";

const row = (payTo: string) => ({ payTo });

test("two people who share a payout address are checked together", () => {
  const rows = [row("ANA"), row("DESK"), row("DESK")];
  const paid = new Map([
    ["ANA", 5n],
    ["DESK", 7n],
  ]);
  expect(wrongTotals(rows, [5n, 3n, 4n], paid)).toEqual([]);
  expect(wrongTotals(rows, [5n, 3n, 5n], paid)).toEqual([
    { address: "DESK", expected: 8n, received: 7n },
  ]);
});

test("someone who is due nothing needs no payment, and a stranger must not get one", () => {
  expect(wrongTotals([row("ANA"), row("BEN")], [5n, 0n], new Map([["ANA", 5n]]))).toEqual([]);
  expect(wrongTotals([row("ANA")], [0n], new Map([["EVE", 1n]]))).toEqual([
    { address: "EVE", expected: 0n, received: 1n },
  ]);
});

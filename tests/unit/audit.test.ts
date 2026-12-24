import { expect, test } from "bun:test";
import { wrongTotals } from "../../src/lib/audit";
import { received } from "../../src/lib/history";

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

const transfer = (to: string, amount: bigint, from = "POOL", asset = "MOCK:G") => ({
  id: `${to}${amount}`,
  hash: "h",
  at: "2026",
  asset,
  from,
  to,
  amount,
});

test("only the contract's own payments in the same token are added up", () => {
  const all = [
    transfer("ANA", 5n),
    transfer("ANA", 2n),
    transfer("ANA", 9n, "SOMEONE"),
    transfer("ANA", 9n, "POOL", "OTHER:G"),
    transfer("POOL", 50n, "LEAD"),
  ];
  expect(received(all, "POOL", "MOCK:G")).toEqual(new Map([["ANA", 7n]]));
});

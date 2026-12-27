import { expect, test } from "bun:test";
import { toUnits } from "../../src/lib/amount";
import { toSheet } from "../../web/repayment/sheet";

const u = toUnits;
const row = (who: string, prior: string, catchUp: string) => ({
  claimant: who,
  payTo: who,
  owed: u("100"),
  prior: u(prior),
  catchUp: u(catchUp),
});
// The practice story: round one paid Ana and Ben 40 each, and skipped Cam and Dee.
const debts = {
  asset: "MOCK:G",
  code: "MOCK",
  level: 0.4,
  rows: [
    row("ANA", "40", "0"),
    row("BEN", "40", "0"),
    row("CAM", "0", "40"),
    row("DEE", "0", "40"),
  ],
  owed: u("320"),
  catchUp: u("80"),
};

test("a table that is not on the ledger has the debts only", () => {
  expect(toSheet(debts, undefined, 0n).split("\n")).toEqual([
    "claimant,pay_to,owed,paid_before",
    "ANA,ANA,100,40",
    "BEN,BEN,100,40",
    "CAM,CAM,100,0",
    "DEE,DEE,100,0",
    "",
  ]);
});

test("a live repayment has what was paid, what waits, and what more would pay, exactly", () => {
  const paid = [u("30"), u("30"), u("70"), u("40")];
  const pool = { counted: u("200"), delivered: u("170"), paid };
  const [head, ana, , , dee] = toSheet(debts, pool, u("0.0000007")).split("\n");
  expect(head).toBe(
    "claimant,pay_to,owed,paid_before,paid_here,due_now,would_get_if_0.0000007_more_came_back",
  );
  // Seven stroops are split by what is still owed, and fractions are rounded down.
  expect(ana).toBe("ANA,ANA,100,40,30,0,0.0000001");
  expect(dee).toBe("DEE,DEE,100,0,40,30,0.0000001");
});

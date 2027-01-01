import { expect, test } from "bun:test";
import { type Assignment, reconcile } from "../../src/lib/attribution";
import { type Debt, fromUnits, parseDebts, toCsv, toTable, toUnits } from "../../src/lib/debts";
import type { Payment } from "../../src/lib/payouts";
import { due } from "../../src/lib/rule";
import { buildTable } from "../../src/lib/table";

function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Incomplete test fixture");
  return value;
}
const records = parseDebts(await Bun.file("examples/shared/debts.csv").text());
const payments: Payment[] = await Bun.file("examples/shared/payments.json").json();
const choices: Assignment[] = await Bun.file("examples/shared/decisions.json").json();
const decision = required(choices[0]);
const incident = await Bun.file("examples/incident.json").json();
function next(rows: Debt[]) {
  const asset = required(toTable(incident, rows).assets[0]);
  const { table } = buildTable(asset.rows);
  return asset.rows.map((row) => fromUnits(due(table, row, toUnits("40"))));
}
test("same destination, different next-round credits, no input edits", () => {
  const { report, corrected } = reconcile(records, payments, choices);
  expect(report.pending).toBe(0);
  expect(report.changes).toHaveLength(2);
  expect(next(records)).toEqual(["0", "20", "20"]);
  expect(next(parseDebts(toCsv(required(corrected))))).toEqual(["0", "0", "40"]);
  expect(JSON.stringify(report)).not.toContain(decision.evidence);
});
test("a partial decision never finalizes a shared group", () => {
  const split = [
    required(payments[0]),
    { ...required(payments[1]), amount: "20" },
    { ...required(payments[1]), id: "3", amount: "20" },
  ];
  const result = reconcile(records, split, [{ ...decision, amount: "20" }]);
  expect(result.report.pending).toBe(1);
  expect(result.report.changes).toEqual([]);
  expect(result.corrected).toBeNull();
});
test("a reversed payment cannot support a credit", () => {
  const reversed = { ...required(payments[1]), id: "9", sent: "taken back" as const };
  expect(reconcile(records, [...payments, reversed], choices).report.reversed).toBe(1);
  expect(() =>
    reconcile(records, [...payments, reversed], [...choices, { ...decision, id: "9" }]),
  ).toThrow();
});
test("reject stale, empty, duplicate or misdirected evidence", () => {
  for (const edit of [
    { to: "other" },
    { asset: "other" },
    { amount: "39" },
    { claimant: required(records[0]).claimant },
    { evidence: " " },
    { id: "1" },
  ]) {
    expect(() => reconcile(records, payments, [{ ...decision, ...edit }])).toThrow();
  }
  expect(() => reconcile(records, payments, [decision, decision])).toThrow();
});
test("reject inconsistent source lists and over-credit", () => {
  expect(() => reconcile(records, [...payments, required(payments[0])], choices)).toThrow();
  expect(() => reconcile([...records, required(records[0])], payments, choices)).toThrow();
  expect(() => reconcile(records, payments.slice(1), choices)).toThrow();
  expect(() =>
    reconcile(
      records.map((r, i) => (i === 1 ? { ...r, owed: toUnits("30") } : r)),
      payments,
      choices,
    ),
  ).toThrow();
});
test("public snapshot reproduces the saved review and blocks CSV output", async () => {
  const args = ["data/comet/debts.csv", "data/comet/payments.json", "examples/comet-credit.json"];
  const report = Bun.spawnSync([process.execPath, "src/cli/reconcile.ts", ...args]);
  expect(report.exitCode).toBe(1);
  expect(report.stdout.toString()).toEqual(await Bun.file("docs/comet-credits.json").text());
  const summary = JSON.parse(report.stdout.toString());
  expect(summary).toMatchObject({ operations: 947, shared: 4, pending: 3 });
  expect(summary.changes.map((r: { assigned: string }) => r.assigned)).toEqual(["23.7928999", "0"]);
  const blocked = Bun.spawnSync([process.execPath, "src/cli/reconcile.ts", ...args, "--csv"]);
  expect(blocked.exitCode).toBe(1);
  expect(blocked.stdout.length).toBe(0);
});

test("the counts-only report omits addresses, operation IDs and evidence", () => {
  const run = Bun.spawnSync([
    process.execPath,
    "src/cli/reconcile.ts",
    "examples/shared/debts.csv",
    "examples/shared/payments.json",
    "examples/shared/decisions.json",
    "--summary",
  ]);
  expect(run.exitCode).toBe(0);
  expect(JSON.parse(run.stdout.toString())).toEqual({
    status: "reconciled",
    operations: 2,
    reversed: 0,
    shared: 1,
    pending: 0,
    changedCredits: 2,
  });
});

import { expect, test } from "bun:test";
import { parseRows, toIncident } from "../../src/comet/entitlements";
import { ASSETS } from "../../src/comet/incident";
import { toUnits } from "../../src/lib/amount";
import type { Payment } from "../../src/lib/payouts";

const source = await Bun.file("data/comet/entitlements.csv").text();
const payments: Payment[] = await Bun.file("data/comet/payments.json").json();
const rows = parseRows(source);

// A hypothesis about this particular historical batch, never a rule for new payouts.
function planned(row: Record<string, string>, symbol: string) {
  const amount = BigInt(row[`paid_now_${symbol}`] ?? "");
  return amount >= 100_000n ? amount : 0n;
}

test("the 0.01 hypothesis reproduces all 947 operations, including repeated destinations", () => {
  expect(payments).toHaveLength(947);
  expect(new Set(payments.map((p) => p.id)).size).toBe(947);
  const plan = Object.entries(ASSETS).flatMap(([symbol, { name }]) =>
    rows.flatMap((row) => {
      const amount = planned(row, symbol);
      return amount ? [`${name} ${row.pay_to} ${amount}`] : [];
    }),
  );
  const actual = payments.map((p) => `${p.asset} ${p.to} ${toUnits(p.amount)}`);
  expect(plan.sort()).toEqual(actual.sort());
});

test("six row credits differ under proportional attribution but every destination total agrees", () => {
  const { debts } = toIncident(source, payments);
  const byClaimant = new Map(rows.map((row) => [row.payee, row]));
  const differences = new Map<string, bigint[]>();
  for (const debt of debts) {
    const row = byClaimant.get(debt.claimant);
    const symbol = Object.entries(ASSETS).find(([, a]) => a.name === debt.asset)?.[0];
    if (!row || !symbol) throw new Error("No source row or asset");
    expect(row.pay_to).toBe(debt.payTo);
    const delta = debt.paid - planned(row, symbol);
    if (delta === 0n) continue;
    const key = `${debt.asset} ${debt.payTo}`;
    const group = differences.get(key) ?? [];
    group.push(delta);
    differences.set(key, group);
  }
  expect(differences.size).toBe(3);
  const shifts = [];
  for (const [key, group] of differences) {
    expect(group).toHaveLength(2);
    expect(group.reduce((total, d) => total + d, 0n)).toBe(0n);
    shifts.push(`${key.split(":")[0]} ${group.find((d) => d > 0n)}`);
  }
  expect(shifts.sort()).toEqual(["BLND 1", "BLND 18", "USDC 383"]);
});

test("the offline review shows both interpretations of the same USDC receipt", async () => {
  const proc = Bun.spawn([process.execPath, "src/cli/review-comet.ts"], { stdout: "pipe" });
  const report = await new Response(proc.stdout).json();
  expect(await proc.exited).toBe(0);
  expect(report.exceptions).toHaveLength(6);
  for (const [prefix, credit, share, matches] of [
    ["GBM5OQ", "23.7928999", "23.7928616", true],
    ["GDMKNQ", "0", "0.0000383", false],
  ] as const) {
    expect(report.exceptions).toContainEqual(
      expect.objectContaining({
        asset: "usdc",
        claimant: expect.stringMatching(new RegExp(`^${prefix}`)),
        thresholdHypothesis: credit,
        proportional: share,
        operationsAtDestination: [
          { id: "279597818305413121", amount: "23.7928999", matchesPlannedAmount: matches },
        ],
      }),
    );
  }
});

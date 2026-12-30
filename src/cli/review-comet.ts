import { parseRows, toIncident } from "../comet/entitlements";
import { ASSETS } from "../comet/incident";
import { fromUnits, toUnits } from "../lib/amount";
import type { Payment } from "../lib/payouts";

// Comparison only. Never feed an inferred threshold into settlement.
const csv = await Bun.file("data/comet/entitlements.csv").text();
const payments: Payment[] = await Bun.file("data/comet/payments.json").json();
const rows = parseRows(csv);
const { debts } = toIncident(csv, payments);
const exceptions = [];
for (const [symbol, { name }] of Object.entries(ASSETS)) {
  const plan = new Map(rows.map((row) => [row.payee, BigInt(row[`paid_now_${symbol}`] ?? "")]));
  for (const debt of debts) {
    if (debt.asset !== name) continue;
    const planned = plan.get(debt.claimant);
    if (planned === undefined) throw new Error("Missing claimant in snapshot");
    const candidate = planned >= 100_000n ? planned : 0n;
    if (candidate === debt.paid) continue;
    const receipts = payments.filter((p) => p.asset === name && p.to === debt.payTo);
    exceptions.push({
      asset: symbol,
      claimant: debt.claimant,
      destination: debt.payTo,
      planned: fromUnits(planned),
      thresholdHypothesis: fromUnits(candidate),
      proportional: fromUnits(debt.paid),
      operationsAtDestination: receipts.map((p) => ({
        id: p.id,
        amount: p.amount,
        matchesPlannedAmount: toUnits(p.amount) === planned,
      })),
    });
  }
}
console.log(
  JSON.stringify(
    {
      notice:
        "Public snapshot only. The 0.01 minimum is a hypothesis. Verify each flagged credit against claimant-level records before locking.",
      exceptions,
    },
    null,
    2,
  ),
);

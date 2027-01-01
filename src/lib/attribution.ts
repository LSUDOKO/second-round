import { fromUnits, TableError, toUnits } from "./amount";
import type { Debt } from "./debts";
import type { Payment } from "./payouts";

// One operation per credit. Never guess which claimant a pooled payment covered.
export type Assignment = Pick<Payment, "id" | "asset" | "to" | "amount"> & {
  claimant: string;
  evidence: string;
};

export function reconcile(debts: Debt[], payments: Payment[], assignments: Assignment[]) {
  if (!Array.isArray(payments) || !Array.isArray(assignments) || !debts.length)
    throw new TableError("Expected debts, a payment list and a decision list.");
  const groups = new Map<string, Debt[]>();
  const credits = new Map<Debt, bigint>();
  const unique = new Set<string>();
  for (const row of debts) {
    const id = `${row.asset} ${row.claimant}`;
    if (unique.has(id) || row.paid > row.owed)
      throw new TableError("Duplicate claimant or excessive prior credit.");
    unique.add(id);
    const key = `${row.asset} ${row.payTo}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
    credits.set(row, 0n);
  }
  const decisions = new Map<string, Assignment>();
  for (const a of assignments) {
    if (
      !a ||
      typeof a.id !== "string" ||
      decisions.has(a.id) ||
      typeof a.evidence !== "string" ||
      !a.evidence.trim()
    )
      throw new TableError("Supply one decision and evidence reference per operation.");
    decisions.set(a.id, a);
  }
  const ids = new Set<string>();
  const totals = new Map<string, bigint>();
  const unresolved = new Set<string>();
  const queue = [];
  let reversed = 0;
  for (const p of payments) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !/^\d+$/.test(p.id) ||
      ids.has(p.id) ||
      typeof p.amount !== "string" ||
      typeof p.asset !== "string" ||
      typeof p.to !== "string" ||
      !["directly", "claimed", "waiting to be claimed", "taken back"].includes(p.sent)
    )
      throw new TableError("Malformed or repeated operation.");
    ids.add(p.id);
    const units = toUnits(p.amount);
    if (!units) throw new TableError("Payment amount must be positive.");
    if (p.sent === "taken back") {
      reversed++;
      continue;
    }
    const key = `${p.asset} ${p.to}`;
    const group = groups.get(key);
    if (!group) throw new TableError("A payment has no matching asset and destination.");
    totals.set(key, (totals.get(key) ?? 0n) + units);
    let owner = group[0];
    if (group.length > 1) {
      const a = decisions.get(p.id);
      const { id, asset, to, amount } = p;
      queue.push({
        id,
        asset,
        to,
        amount,
        candidates: group.map((r) => r.claimant),
        assignedTo: a?.claimant ?? null,
      });
      if (!a) {
        unresolved.add(key);
        continue;
      }
      if (a.asset !== asset || a.to !== to || a.amount !== amount)
        throw new TableError("Decision does not match the original transfer.");
      owner = group.find((r) => r.claimant === a.claimant);
      decisions.delete(id);
    }
    if (!owner) throw new TableError("Claimant does not belong to this asset and destination.");
    const paid = (credits.get(owner) ?? 0n) + units;
    if (paid > owner.owed) throw new TableError("Assigned payments exceed the entitlement.");
    credits.set(owner, paid);
  }
  if (decisions.size)
    throw new TableError("Decision refers to an unknown, reversed or unshared payment.");
  const changes = [];
  for (const [key, group] of groups) {
    if (group.reduce((s, r) => s + r.paid, 0n) !== (totals.get(key) ?? 0n))
      throw new TableError(
        "Prior credits do not balance to the supplied receipts by asset and destination.",
      );
    if (unresolved.has(key)) continue;
    for (const r of group) {
      const paid = credits.get(r) ?? 0n;
      if (paid !== r.paid)
        changes.push({
          asset: r.asset,
          claimant: r.claimant,
          previous: fromUnits(r.paid),
          assigned: fromUnits(paid),
          remaining: fromUnits(r.owed - paid),
        });
    }
  }
  const pending = queue.filter((p) => !p.assignedTo).length;
  const report = {
    status: pending ? "needs evidence" : "reconciled",
    operations: payments.length,
    reversed,
    shared: queue.length,
    pending,
    queue,
    changes,
  };
  return {
    report,
    corrected: pending ? null : debts.map((r) => ({ ...r, paid: credits.get(r) ?? 0n })),
  };
}

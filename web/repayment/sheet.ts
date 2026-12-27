import { fromUnits } from "../../src/lib/amount";
import { due } from "../../src/lib/rule";
import type { LivePool } from "../chain";
import type { Debts } from "../tables";

/**
 * One asset's rows as a spreadsheet, with exact amounts. The page rounds to two decimals, and a
 * team that keeps books needs all seven. `extra` is the money that the visitor asked about.
 */
export function toSheet(debts: Debts, pool: LivePool | undefined, extra: bigint): string {
  const counted = pool?.counted ?? 0n;
  const head = ["claimant", "pay_to", "owed", "paid_before"];
  if (pool) head.push("paid_here", "due_now");
  if (extra > 0n) head.push(`would_get_if_${fromUnits(extra)}_more_came_back`);
  const lines = debts.rows.map((row, index) => {
    const now = due(debts, row, counted);
    const cells = [row.claimant, row.payTo, fromUnits(row.owed), fromUnits(row.prior)];
    const paid = pool?.paid[index];
    if (pool) cells.push(...(paid === undefined ? ["", ""] : [paid, now - paid].map(fromUnits)));
    if (extra > 0n) cells.push(fromUnits(due(debts, row, counted + extra) - now));
    return cells.join();
  });
  return [head.join(), ...lines, ""].join("\n");
}

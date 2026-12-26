import { toTable } from "../lib/debts";
import type { Payment } from "../lib/payouts";
import { due } from "../lib/rule";
import { buildTable } from "../lib/table";
import { toIncident } from "./entitlements";

/** Example deposits in the smallest unit: 1,000,000 BLND and 10,000 USDC. */
const DEPOSITS: Record<string, bigint> = { BLND: 10_000_000_000_000n, USDC: 100_000_000_000n };
const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

/**
 * A calculation, not something that happened: the payer takes back every balance that nobody has
 * collected, and only then makes the table. Each deposit is shared with the catch-up and without it.
 */
export function ifTakenBack(entitlements: string, payments: Payment[]) {
  const waiting = payments.filter(({ sent }) => sent === "waiting to be claimed");
  const missed = new Set(waiting.map(({ asset, to }) => `${asset} ${to}`));
  const after = payments.map((payment): Payment => {
    return waiting.includes(payment) ? { ...payment, sent: "taken back" } : payment;
  });
  const { incident, debts } = toIncident(entitlements, after);
  const table = toTable(incident, debts);
  const assets = table.assets.map(({ asset, rows }) => {
    const code = asset.split(":")[0] ?? "";
    const deposit = DEPOSITS[code] ?? 0n;
    const plain = rows.map((row) => ({ ...row, catchUp: 0n }));
    const [ruled, unruled] = [rows, plain].map((some) => {
      const totals = buildTable(some).table;
      return some.map((row) => due(totals, row, deposit));
    });
    const group = (mine: boolean) => {
      const members = rows.flatMap(({ payTo }, i) =>
        missed.has(`${asset} ${payTo}`) === mine ? [i] : [],
      );
      const paid = (shares: bigint[] = []) => sum(members.map((i) => shares[i] ?? 0n));
      return { people: members.length, withRule: paid(ruled), without: paid(unruled) };
    };
    const catchUp = sum(rows.map((row) => row.catchUp));
    return { code, deposit, catchUp, missed: group(true), others: group(false), shares: ruled };
  });
  return { table, assets };
}

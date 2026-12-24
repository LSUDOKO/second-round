import { type Debt, fromUnits, type Incident } from "../lib/debts";
import { TableError } from "../lib/file";
import type { Payment } from "../lib/payouts";
import { settle } from "../lib/settle";
import { ASSETS, SOURCE } from "./incident";

/** Reads the published CSV. Its first line is a comment, and some cells are quoted lists. */
export function parseRows(csv: string): Record<string, string>[] {
  const [, header, ...lines] = csv.trim().split("\n");
  const cells = (line: string) =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
      ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain ?? "",
    );
  const names = cells(header ?? "");
  return lines.map((line, i) => {
    const values = cells(line);
    if (values.length !== names.length) throw new TableError(`Row ${i + 1} is damaged.`);
    return Object.fromEntries(names.map((name, column) => [name, values[column] ?? ""]));
  });
}

/** Who is owed what comes from the published CSV. What they already got comes from the ledger. */
export function toIncident(
  csv: string,
  payments: Payment[],
): { incident: Incident; debts: Debt[] } {
  const rows = parseRows(csv);
  const incident: Incident = {
    name: "Blend Comet pool, 25 August 2026. A calculation on public data, not a repayment",
    network: "public",
    sources: [SOURCE, "Payments of 23 October 2026, read from Horizon"],
    excluded: [],
    roundOne: {},
  };
  const debts: Debt[] = [];

  for (const [column, { name, funds }] of Object.entries(ASSETS)) {
    const amount = (row: Record<string, string>, prefix: string) =>
      BigInt(row[prefix + column] ?? 0);
    let total = 0n;
    for (const row of rows) {
      const owed = amount(row, "entitled_");
      total += owed;
      const [claimant, payTo] = [row.payee ?? "", row.pay_to ?? ""];
      if (owed > 0n) debts.push({ asset: name, claimant, payTo, owed, paid: 0n });
      if (owed === 0n && amount(row, "excluded_") > 0n) {
        const rules = JSON.parse(row.exclusion_rules ?? "[]").join(", ");
        const reason = `Left out by the source under ${rules}`;
        incident.excluded.push({ asset: name, claimant, reason });
      }
    }
    incident.roundOne[name] = { paid: fromUnits(funds), of: fromUnits(total) };
  }
  return { incident, debts: settle(debts, payments) };
}

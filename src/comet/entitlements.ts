import { type Debt, fromUnits, type Incident } from "../lib/debts";
import { TableError } from "../lib/file";
import { type Payment, received } from "./ledger";

const SOURCE =
  "https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/out/entitlements-64112319.csv";

/** The two assets, and the money round one shared out, from docs/funds.json in the source. */
const ASSETS = {
  blnd: {
    name: "BLND:GDJEHTBE6ZHUXSWFI642DCGLUOECLHPF3KSXHPXTSTJ7E3JF6MQ5EZYY",
    funds: 252_147_178_089_322n,
  },
  usdc: {
    name: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    funds: 2_018_057_309_318n,
  },
};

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
  const got = received(payments);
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
    const owedAt = new Map<string, bigint>();
    let total = 0n;
    for (const row of rows) {
      const owed = amount(row, "entitled_");
      const payTo = row.pay_to ?? "";
      owedAt.set(payTo, (owedAt.get(payTo) ?? 0n) + owed);
      total += owed;
      if (owed === 0n && amount(row, "excluded_") > 0n) {
        const rules = JSON.parse(row.exclusion_rules ?? "[]").join(", ");
        const reason = `Left out by the source under ${rules}`;
        incident.excluded.push({ asset: name, claimant: row.payee ?? "", reason });
      }
    }
    for (const row of rows) {
      const owed = amount(row, "entitled_");
      if (owed === 0n) continue;
      const payTo = row.pay_to ?? "";
      // Two payout addresses each serve two people. The ledger shows one sum for both, so it is
      // split by what each is owed.
      const paid = ((got.get(`${name} ${payTo}`) ?? 0n) * owed) / (owedAt.get(payTo) ?? owed);
      debts.push({ asset: name, claimant: row.payee ?? "", payTo, owed, paid });
    }
    incident.roundOne[name] = { paid: fromUnits(funds), of: fromUnits(total) };
  }
  return { incident, debts };
}

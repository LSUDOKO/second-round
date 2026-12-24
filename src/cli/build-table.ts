import { type Incident, parseDebts, toCsv, toTable } from "../lib/debts";
import { hashOf, TableError, toJson } from "../lib/file";
import type { Round } from "../lib/payouts";
import { fromLedger } from "../lib/settle";
import { run } from "./run";

const USAGE = `bun run build-table <incident.json> <debts.csv> <table.json>

With "paidBy" in the incident instead of "roundOne", the ledger says who was already paid:
  "paidBy": { "payers": ["G..."], "from": "2026-10-23", "to": "2026-10-23" }
The records with those payments are then written next to the table, as <table>.csv.`;

run(USAGE, 3, async (args) => {
  const [path, csv, out] = args as [string, string, string];
  const { paidBy, ...incident }: Incident & { paidBy?: Round } = await Bun.file(path).json();
  const debts = parseDebts(await Bun.file(csv).text());
  if (paidBy && incident.roundOne) throw new TableError("Give paidBy or roundOne, not both.");
  const built = incident.roundOne
    ? { incident, debts, notes: [] }
    : await fromLedger(incident, debts, paidBy);
  const table = toTable(built.incident, built.debts);
  const text = toJson(table);
  await Bun.write(out, text);
  for (const { asset, rows } of table.assets) console.log(`${asset}: ${rows.length} people`);
  for (const note of built.notes) console.log(`LOOK AT  ${note}`);
  console.log(`Wrote ${out}\nsha256 ${Buffer.from(hashOf(text)).toString("hex")}`);
  if (paidBy) {
    const records = out.replace(/(\.json)?$/, ".csv");
    await Bun.write(records, toCsv(built.debts));
    console.log(`Wrote ${records}`);
  }
});

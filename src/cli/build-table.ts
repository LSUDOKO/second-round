import { parseDebts, toTable } from "../lib/debts";
import { hashOf, toJson } from "../lib/file";
import { run } from "./run";

run("bun run build-table <incident.json> <debts.csv> <table.json>", 3, async (args) => {
  const [incident, csv, out] = args as [string, string, string];
  const table = toTable(await Bun.file(incident).json(), parseDebts(await Bun.file(csv).text()));
  const text = toJson(table);
  await Bun.write(out, text);
  for (const { asset, rows } of table.assets) console.log(`${asset}: ${rows.length} people`);
  console.log(`Wrote ${out}\nsha256 ${Buffer.from(hashOf(text)).toString("hex")}`);
});

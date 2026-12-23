import { leftOut, problems } from "../lib/check";
import { fromUnits, parseDebts } from "../lib/debts";
import { hashOf, parseTable } from "../lib/file";
import { buildTable } from "../lib/table";
import { run } from "./run";

run("bun run check-table <table.json> <debts.csv>", 2, async (args) => {
  const [path, csv] = args as [string, string];
  const text = await Bun.file(path).text();
  const file = parseTable(text);
  const debts = parseDebts(await Bun.file(csv).text());
  const found = problems(file, debts);

  console.log(`${file.name}\nsha256 ${Buffer.from(hashOf(text)).toString("hex")}`);
  for (const { asset, rows } of file.assets) {
    const { table } = buildTable(rows);
    console.log(`\n${asset}`);
    console.log(`  people    ${rows.length}`);
    console.log(`  owed      ${fromUnits(table.owed)}`);
    console.log(`  catch-up  ${fromUnits(table.catchUp)}`);
    console.log(`  root      ${Buffer.from(table.root).toString("hex")}`);
  }
  const left = leftOut(file, debts);
  if (left.length) console.log(`\nLeft out on purpose: ${left.length}. Read the reasons`);
  for (const { code, claimant, unpaid, reason } of left) {
    const amount = unpaid === undefined ? "not in the source" : `${fromUnits(unpaid)} unpaid`;
    console.log(`  ${claimant}  ${code}: ${amount}. ${reason}`);
  }
  for (const problem of found) console.log(`\nPROBLEM  ${problem}`);
  console.log(found.length ? `\n${found.length} problems found` : "\nThe table matches its source");
  return found.length === 0;
});

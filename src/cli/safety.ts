import { fromUnits } from "../lib/debts";
import { parseTable } from "../lib/file";
import { checkSafety, warnings } from "../lib/safety";
import { run } from "./run";

run("bun run safety <table.json>", 1, async ([path = ""]) => {
  const table = parseTable(await Bun.file(path).text());
  const safety = await checkSafety(table);
  const ready = safety.payments - safety.blocked.length;
  const { accounts, trustlines, xlm } = safety.help;
  console.log(`${table.name}\n`);
  console.log(`${ready} of ${safety.payments} payments would arrive today`);
  console.log(
    `XLM budget  at most ${fromUnits(xlm)}, for ${accounts} accounts and ${trustlines} trustlines`,
  );
  for (const warning of warnings(safety)) console.log(`\nWARNING  ${warning}`);
});

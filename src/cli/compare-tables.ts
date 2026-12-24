import { compare, describeChange } from "../lib/compare";
import { fromUnits } from "../lib/debts";
import { hashOf, parseTable } from "../lib/file";
import { run } from "./run";

run("bun run compare-tables <old.json> <new.json>", 2, async (paths) => {
  const [before, after] = await Promise.all(
    paths.map(async (path) => {
      const text = await Bun.file(path).text();
      console.log(`${path}  sha256 ${hashOf(text).toHex()}`);
      return parseTable(text);
    }),
  );
  if (!before || !after) return false;
  const changes = compare(before, after);
  for (const change of changes) {
    const code = change.asset.split(":")[0];
    console.log(`${code}  ${change.claimant} ${describeChange(change, fromUnits)}`);
  }
  console.log(changes.length ? `${changes.length} lines differ` : "No person's line differs");
});

import { pilot } from "../lib/pilot";

// Keep even malformed or private input out of error reporting services.
const args = process.argv.slice(2);
if (args.length !== 0 && args.length !== 2) {
  console.error("Usage: bun run pilot [table.json debts.csv]");
  process.exit(2);
}
const [table = "data/comet/table.json", source = "data/comet/debts.csv"] = args;
try {
  const report = pilot(await Bun.file(table).text(), await Bun.file(source).text());
  console.log(JSON.stringify(report, null, 2));
} catch {
  console.error(
    "Rehearsal stopped. Check both file paths and run bun run check-table <table.json> <debts.csv> locally to inspect the source.",
  );
  process.exitCode = 1;
}

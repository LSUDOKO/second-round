import { TableError } from "../lib/amount";
import { reconcile } from "../lib/attribution";
import { parseDebts, toCsv } from "../lib/debts";

// Local review only. No error telemetry or logging of private input.
const args = process.argv.slice(2);
const csv = args.at(-1) === "--csv";
const summary = args.at(-1) === "--summary";
if (csv || summary) args.pop();
if (![0, 2, 3].includes(args.length)) {
  console.error(
    "Usage: bun run reconcile [debts.csv payments.json [decisions.json]] [--csv|--summary]",
  );
  process.exit(2);
}
const [records = "data/comet/debts.csv", receipts = "data/comet/payments.json", decisions] = args;
try {
  const result = reconcile(
    parseDebts(await Bun.file(records).text()),
    await Bun.file(receipts).json(),
    decisions ? await Bun.file(decisions).json() : [],
  );
  if (!result.corrected) process.exitCode = 1;
  if (summary) {
    const { status, operations, reversed, shared, pending, changes } = result.report;
    console.log(
      JSON.stringify(
        { status, operations, reversed, shared, pending, changedCredits: changes.length },
        null,
        2,
      ),
    );
  } else if (!csv) console.log(JSON.stringify(result.report, null, 2));
  else if (result.corrected) process.stdout.write(toCsv(result.corrected));
  else console.error("Unresolved operations. No CSV generated.");
} catch (err) {
  console.error(
    summary
      ? "Invalid review input. Check the files locally."
      : err instanceof TableError
        ? err.message.replace(/\p{C}/gu, " ")
        : "Check file paths and JSON syntax.",
  );
  process.exitCode = 2;
}

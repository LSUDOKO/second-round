import { impact } from "../lib/impact";
import { matchesSummary, summary } from "../lib/summary";

// Local files can contain private claimant data. Never send a parse failure to telemetry.
const args = process.argv.slice(2);
const verify = args[0] === "--verify";
if (verify) args.shift();
const path = verify ? args.shift() : undefined;
const aggregate = args[0] === "--summary";
if (aggregate) args.shift();
if ((verify && (!path || aggregate)) || (args.length !== 0 && args.length !== 2)) {
  console.error(
    "Usage: bun run impact [--summary | --verify summary.json] [before.json after.json]",
  );
  process.exit(2);
}
try {
  const [before, after] = args.length
    ? args
    : ["fixtures/impact/before.json", "fixtures/impact/after.json"];
  if (!before || !after) throw new Error("Missing path");
  const report = impact(await Bun.file(before).text(), await Bun.file(after).text());
  if (path) {
    if (matchesSummary(report, await Bun.file(path).text())) {
      console.log("The summary matches this pair of files. This does not authenticate a reviewer.");
    } else {
      console.error("Summary mismatch. Check both versions and the original summary export.");
      process.exitCode = 1;
    }
  } else console.log(JSON.stringify(aggregate ? summary(report) : report, null, 2));
} catch {
  console.error(
    "Comparison stopped. Check the paths, debt rows, networks and ordered asset IDs. Use the Check page for details.",
  );
  process.exitCode = 1;
}

import { toIncident } from "../comet/entitlements";
import { PAYER, ROUND_ONE_DAY } from "../comet/incident";
import { problems } from "../lib/check";
import { fromUnits, toCsv, toTable } from "../lib/debts";
import { toJson } from "../lib/file";
import { type Payment, readPayouts } from "../lib/payouts";
import { run } from "./run";

const at = (name: string) => new URL(`../../data/comet/${name}`, import.meta.url);

/** Rebuilds data/comet from its two sources. `--live` reads the payments from Horizon again. */
run("bun run import-comet [--live]", [0, 1], async ([flag]) => {
  if (flag === "--live") {
    const payments = await readPayouts(
      { payers: [PAYER], from: ROUND_ONE_DAY, to: ROUND_ONE_DAY },
      "public",
    );
    await Bun.write(at("payments.json"), `${JSON.stringify(payments, null, 1)}\n`);
  }
  const payments: Payment[] = await Bun.file(at("payments.json")).json();
  const { incident, debts } = toIncident(await Bun.file(at("entitlements.csv")).text(), payments);
  const table = toTable(incident, debts);
  await Bun.write(at("debts.csv"), toCsv(debts));
  await Bun.write(at("table.json"), toJson(table));

  for (const { asset, rows } of table.assets) {
    const sent = payments.filter((p) => p.asset === asset);
    const waiting = sent.filter((p) => p.sent === "waiting to be claimed");
    const owed = rows.reduce((sum, row) => sum + row.owed - row.prior, 0n);
    const behind = rows.filter((row) => row.catchUp > 0n);
    const catchUp = behind.reduce((sum, row) => sum + row.catchUp, 0n);
    console.log(`${asset.split(":")[0]}
  payments on the ledger  ${sent.length}
  still waiting           ${waiting.length}
  people still owed       ${rows.length}
  amount still owed       ${fromUnits(owed)}
  catch-up                ${fromUnits(catchUp)} in ${behind.length} rows`);
  }
  const found = problems(table, debts);
  for (const problem of found) console.log(`PROBLEM  ${problem}`);
  return found.length === 0;
});

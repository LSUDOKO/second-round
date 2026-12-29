import cometDebts from "../../data/comet/debts.csv?url";
import cometTable from "../../data/comet/table.json?url";
import csv from "../../examples/debts.csv?raw";
import incident from "../../examples/incident.json";
import { PAYER, ROUND_ONE_DAY, SOURCE } from "../../src/comet/incident";
import { fromUnits } from "../../src/lib/amount";
import { type LeftOut, leftOut, problems } from "../../src/lib/check";
import { compare, describeChange } from "../../src/lib/compare";
import { type Incident, parseDebts, toCsv, toTable } from "../../src/lib/debts";
import {
  type AssetTable,
  hashOf,
  parseTable,
  TableError,
  type TableFile,
  toJson,
} from "../../src/lib/file";
import { pilot } from "../../src/lib/pilot";
import { checkSafety, type Safety, warnings } from "../../src/lib/safety";
import { fromLedger } from "../../src/lib/settle";
import { buildTable } from "../../src/lib/table";

export { describe } from "../wallet";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export type Report = {
  projection?: ReturnType<typeof pilot>;
  problems: string[];
  leftOut: LeftOut[];
  hash: string;
  assets: { asset: string; code: string; people: number; root: string }[];
};

/** The same checks as `bun run check-table`. Throws a TableError for a file it cannot read. */
export function check(table: string, source: string): Report {
  const file = read(table);
  const debts = parseDebts(source);
  const issues = problems(file, debts);
  if (!file.assets.length) issues.push("The table has no assets.");
  const projection = issues.length ? undefined : pilot(table, source);
  return {
    projection,
    problems: issues,
    leftOut: leftOut(file, debts),
    hash: hex(hashOf(table)),
    assets: file.assets.map(({ asset, rows }, i) => ({
      asset,
      code: asset.split(":")[0] ?? asset,
      people: rows.length,
      root: projection?.assets[i]?.root ?? hex(buildTable(rows).table.root),
    })),
  };
}

export function read(text: string) {
  try {
    return parseTable(text);
  } catch (error) {
    if (error instanceof TableError) throw error;
    // Bad JSON is a SyntaxError. JSON of the wrong shape, such as null, is a TypeError.
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new TableError(
        "The table is not a Second Round table file. Did you swap the two files?",
      );
    }
    throw error;
  }
}

export type Difference = { code: string; claimant: string; text: string };

/** The same as `bun run compare-tables`. */
export const differences = (before: string, after: string): Difference[] =>
  compare(read(before), read(after)).map((change) => ({
    code: change.asset.split(":")[0] ?? change.asset,
    claimant: change.claimant,
    text: describeChange(change, fromUnits),
  }));

/** Two versions of the example. In the second, one person is gone and one is owed less. */
export function versions(): [string, string] {
  const before = toTable(incident as Incident, parseDebts(csv));
  const [debts] = before.assets;
  const [first, , ...rest] = debts?.rows ?? [];
  if (!debts || !first) throw new Error("The example has no rows");
  const rows = [{ ...first, owed: first.owed - 100_000_000n }, ...rest];
  return [toJson(before), toJson({ ...before, assets: [{ ...debts, rows }] })];
}

/** The files in `examples/`, or the same table with three mistakes a lead could make. */
export function example(mistakes: boolean): { table: string; source: string } {
  const table = toTable(incident as Incident, parseDebts(csv));
  const rows = table.assets[0]?.rows;
  if (mistakes && rows?.[0] && rows[1]) {
    rows[0].owed *= 10n;
    rows[1].payTo = rows[0].payTo;
    rows.pop();
  }
  return { table: toJson(table), source: csv };
}

/** The real incident's table and records. They are only sent to someone who asks. */
export async function comet(): Promise<{ table: string; source: string }> {
  const [table, source] = await Promise.all(
    [cometTable, cometDebts].map(async (url) => (await fetch(url)).text()),
  );
  return { table: table ?? "", source: source ?? "" };
}

/** Asks the network whether each payment in the table would arrive if it were sent now. */
export async function safety(table: string): Promise<Safety & { warnings: string[] }> {
  const found = await checkSafety(read(table));
  return { ...found, warnings: warnings(found) };
}

export type Form = Record<
  "name" | "network" | "source" | "payers" | "from" | "to" | "owed",
  string
>;

export type Made = {
  table: string;
  records: string;
  hash: string;
  assets: { code: string; people: number; owed: bigint; paid: bigint; share: number }[];
  notes: string[];
  matchesComet: boolean;
};

/** The same as `bun run build-table`, from what someone typed. */
export async function build(form: Form): Promise<Made> {
  const payers = form.payers.split(/[\s,]+/).filter(Boolean);
  const about = {
    name: form.name.trim(),
    network: form.network as "public" | "testnet",
    sources: [form.source.trim()],
    excluded: [],
  };
  const { from, to } = form;
  const round = payers.length ? { payers, from, to } : undefined;
  const { incident, debts, notes } = await fromLedger(about, parseDebts(form.owed), round);
  const made = toTable(incident, debts);
  const table = toJson(made);
  return {
    table,
    records: toCsv(debts),
    hash: hex(hashOf(table)),
    assets: made.assets.map(({ asset, roundOne, rows }) => ({
      code: asset.split(":")[0] ?? asset,
      people: rows.length,
      owed: rows.reduce((sum, row) => sum + row.owed - row.prior, 0n),
      paid: debts.reduce((sum, debt) => (debt.asset === asset ? sum + debt.paid : sum), 0n),
      share: Number((roundOne.paid * 10_000n) / roundOne.of) / 100,
    })),
    notes,
    matchesComet: payers.includes(PAYER) && sameRows(made, parseTable((await comet()).table)),
  };
}

const sameRows = (a: TableFile, b: TableFile) =>
  JSON.stringify(JSON.parse(toJson(a)).assets.map(({ rows }: AssetTable) => rows)) ===
  JSON.stringify(JSON.parse(toJson(b)).assets.map(({ rows }: AssetTable) => rows));

/** The Comet incident as its lead would type it: who is owed what, and who paid on which day. */
export async function cometForm(): Promise<Form> {
  const { source } = await comet();
  const lines = source.trim().split("\n");
  return {
    name: "Blend Comet pool, 25 August 2026. A calculation, not a repayment",
    network: "public",
    source: SOURCE,
    payers: PAYER,
    from: ROUND_ONE_DAY,
    to: ROUND_ONE_DAY,
    owed: lines.map((line) => line.split(",").slice(0, 4).join(",")).join("\n"),
  };
}

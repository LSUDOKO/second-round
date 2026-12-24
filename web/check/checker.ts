import cometDebts from "../../data/comet/debts.csv?url";
import cometTable from "../../data/comet/table.json?url";
import csv from "../../examples/debts.csv?raw";
import incident from "../../examples/incident.json";
import { type LeftOut, leftOut, problems } from "../../src/lib/check";
import { type Incident, parseDebts, toTable } from "../../src/lib/debts";
import { hashOf, parseTable, TableError, toJson } from "../../src/lib/file";
import { checkSafety, type Safety, warnings } from "../../src/lib/safety";
import { buildTable } from "../../src/lib/table";

export { describe } from "../wallet";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export type Report = {
  problems: string[];
  leftOut: LeftOut[];
  hash: string;
  assets: { code: string; people: number; root: string }[];
};

/** The same checks as `bun run check-table`. Throws a TableError for a file it cannot read. */
export function check(table: string, source: string): Report {
  const file = read(table);
  const debts = parseDebts(source);
  return {
    problems: problems(file, debts),
    leftOut: leftOut(file, debts),
    hash: hex(hashOf(table)),
    assets: file.assets.map(({ asset, rows }) => ({
      code: asset.split(":")[0] ?? asset,
      people: rows.length,
      root: hex(buildTable(rows).table.root),
    })),
  };
}

function read(text: string) {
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

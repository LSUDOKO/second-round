import { fromUnits, TableError, toUnits } from "./amount";
import { type AssetTable, catchUp, type TableFile, toAddress, toAsset } from "./file";

export { fromUnits, toUnits };

/** One line of the lead's own records: who is owed what, and what they already received. */
export type Debt = {
  asset: string;
  claimant: string;
  payTo: string;
  owed: bigint;
  paid: bigint;
};

const COLUMNS = ["asset", "claimant", "pay_to", "owed", "paid"];

/**
 * Reads the CSV a lead keeps. An empty `pay_to` means the claimant is paid directly. The `paid`
 * column may be left out if nobody was paid yet, or if the ledger will say who was.
 */
export function parseDebts(csv: string): Debt[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const named = header?.trim();
  const width = named === COLUMNS.join(",") ? 5 : 4;
  if (width === 4 && named !== COLUMNS.slice(0, 4).join(",")) {
    throw new TableError(`The first line must be: ${COLUMNS.join(",")}`);
  }
  return lines.map((line, i) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const [asset = "", claimant = "", payTo, owed = "", paid = "0"] = cells;
    try {
      if (cells.length !== width) throw new TableError(`expected ${width} columns.`);
      toAsset(asset);
      return {
        asset,
        claimant: toAddress(claimant),
        payTo: toAddress(payTo || claimant),
        owed: toUnits(owed),
        paid: toUnits(paid),
      };
    } catch (error) {
      if (!(error instanceof TableError)) throw error;
      throw new TableError(`Line ${i + 2}: ${error.message}`);
    }
  });
}

export const toCsv = (debts: Debt[]): string =>
  [
    COLUMNS.join(","),
    ...debts.map((d) =>
      [d.asset, d.claimant, d.payTo, fromUnits(d.owed), fromUnits(d.paid)].join(","),
    ),
    "",
  ].join("\n");

export type Incident = Omit<TableFile, "assets"> & {
  /** For each asset, the share round one reached, in any unit: { paid: "41", of: "100" }. */
  roundOne: Record<string, { paid: string; of: string }>;
};

/** Turns the lead's records into the table that gets published. */
export function toTable(incident: Incident, debts: Debt[]): TableFile {
  const { roundOne, ...about } = incident;
  const seen = new Set<string>();
  for (const { asset, claimant } of debts) {
    const key = `${asset} ${claimant}`;
    if (seen.has(key)) throw new TableError(`${claimant} is listed twice for ${asset}.`);
    seen.add(key);
  }
  const excluded = new Set(about.excluded.map((e) => `${e.asset} ${e.claimant}`));
  const assets: AssetTable[] = Object.entries(roundOne).map(([asset, share]) => {
    const reached = { paid: toUnits(share.paid), of: toUnits(share.of) };
    if (reached.of === 0n || reached.paid > reached.of) {
      throw new TableError(`roundOne for ${asset} must be a share between 0 and 1.`);
    }
    const rows = debts
      .filter(
        (d) => d.asset === asset && d.owed > d.paid && !excluded.has(`${asset} ${d.claimant}`),
      )
      .map((d) => ({
        claimant: d.claimant,
        payTo: d.payTo,
        owed: d.owed,
        prior: d.paid,
        catchUp: catchUp(d.owed, d.paid, reached),
      }));
    return { asset, roundOne: reached, rows };
  });
  const unknown = debts.find((d) => !(d.asset in roundOne));
  if (unknown) throw new TableError(`roundOne has no share for ${unknown.asset}.`);
  return { ...about, assets };
}

import { type AssetTable, catchUp, TableError, type TableFile, toAddress, toAsset } from "./file";

/** One line of the lead's own records: who is owed what, and what they already received. */
export type Debt = {
  asset: string;
  claimant: string;
  payTo: string;
  owed: bigint;
  paid: bigint;
};

const COLUMNS = ["asset", "claimant", "pay_to", "owed", "paid"];

/** "12.5" to 125000000. Stellar assets have seven decimals. */
export function toUnits(text: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) throw new TableError(`"${text}" is not an amount with up to seven decimals.`);
  return BigInt(match[1] + (match[2] ?? "").padEnd(7, "0"));
}

export function fromUnits(units: bigint): string {
  const digits = `${units}`.padStart(8, "0");
  const fraction = digits.slice(-7).replace(/0+$/, "");
  return digits.slice(0, -7) + (fraction && `.${fraction}`);
}

/** Reads the CSV a lead keeps. An empty `pay_to` means the claimant is paid directly. */
export function parseDebts(csv: string): Debt[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header?.trim() !== COLUMNS.join(",")) {
    throw new TableError(`The first line must be: ${COLUMNS.join(",")}`);
  }
  return lines.map((line, i) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const [asset, claimant, payTo, owed, paid] = cells as [string, string, string, string, string];
    try {
      if (cells.length !== COLUMNS.length) throw new TableError("expected five columns.");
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
  const excluded = new Set(about.excluded.map((e) => `${e.asset} ${e.claimant}`));
  const assets: AssetTable[] = Object.entries(roundOne).map(([asset, share]) => {
    const reached = { paid: toUnits(share.paid), of: toUnits(share.of) };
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

import saved from "../deployments/testnet.json";
import testnetText from "../deployments/testnet-table.json?raw";
import { fromUnits } from "../src/lib/amount";
import type { TableFile } from "../src/lib/file";
import type { Row } from "../src/lib/table";

/** One asset of a published table, with its totals. */
export type Debts = {
  asset: string;
  code: string;
  /** The share of a debt that round one reached, from 0 to 1. */
  level: number;
  rows: Row[];
  /** Everything owed when the table was published, less what round one paid. */
  owed: bigint;
  catchUp: bigint;
};

export type Published = Omit<TableFile, "assets"> & { text: string; assets: Debts[] };

type Text<T> = { [K in keyof T]: T[K] extends bigint ? string : T[K] };

const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);

/**
 * Reads one of the tables this site ships. `src/lib/file.ts` checks files from other people, but
 * it needs the Stellar SDK, and these files were checked when they were made.
 */
export function fromJson(text: string): Published {
  const file = JSON.parse(text);
  const assets = file.assets.map(
    ({
      asset,
      roundOne,
      rows: written,
    }: {
      asset: string;
      roundOne: Text<Fraction>;
      rows: Text<Row>[];
    }) => {
      const rows = written.map((row) => ({
        ...row,
        owed: BigInt(row.owed),
        prior: BigInt(row.prior),
        catchUp: BigInt(row.catchUp),
      }));
      return {
        asset,
        code: asset === "native" ? "XLM" : asset.split(":")[0],
        level: portion(BigInt(roundOne.paid), BigInt(roundOne.of)),
        rows,
        owed: sum(rows.map((row) => row.owed - row.prior)),
        catchUp: sum(rows.map((row) => row.catchUp)),
      };
    },
  );
  return { ...file, text, assets };
}
type Fraction = { paid: bigint; of: bigint };

/** Names the demo gives its four throwaway accounts, in table order. */
export const PEOPLE = ["Ana", "Ben", "Cam", "Dee"];

/** A part of a whole, from 0 to 1, good enough to draw. */
export const portion = (part: bigint, whole: bigint): number =>
  whole === 0n ? 0 : Number((part * 10_000n) / whole) / 10_000;

const exact = new Intl.NumberFormat("en", { maximumFractionDigits: 7 });
const twoPlaces = new Intl.NumberFormat("en", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  roundingMode: "trunc",
});

/** Every digit, for one person's own money. */
export const money = (units: bigint) => exact.format(fromUnits(units) as `${number}`);

/** Two decimals, rounded down, for columns. It never shows a small debt as nothing. */
export const column = (units: bigint) =>
  units > 0n && units < 100_000n ? "under 0.01" : twoPlaces.format(fromUnits(units) as `${number}`);

export const percent = (value: number) => `${Math.floor(value * 1000) / 10}%`;

export const short = (id: string) => `${id.slice(0, 6)}\u2026${id.slice(-6)}`;

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const addressLink = (network: TableFile["network"], id: string) =>
  `https://stellar.expert/explorer/${network}/${id.startsWith("C") ? "contract" : "account"}/${id}`;

/** The repayment that `bun run verify` checks. */
export const TESTNET = { ...saved, table: fromJson(testnetText) };

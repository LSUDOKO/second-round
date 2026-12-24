import { Asset, hash, StrKey } from "@stellar/stellar-sdk";
import { TableError } from "./amount";
import type { Row } from "./table";

export { TableError };

/** One asset in a published table file. Amounts are whole numbers of the smallest unit. */
export type AssetTable = {
  /** "CODE:ISSUER", or "native" for XLM. */
  asset: string;
  /** The share round one reached, as a fraction. People below it are brought up to it first. */
  roundOne: { paid: bigint; of: bigint };
  rows: Row[];
};

/** A published table: everything needed to check a repayment and prove any row of it. */
export type TableFile = {
  name: string;
  network: "public" | "testnet";
  sources: string[];
  /** People left out on purpose, and why. */
  excluded: { asset: string; claimant: string; reason: string }[];
  assets: AssetTable[];
};

export const toJson = (file: TableFile): string =>
  `${JSON.stringify(file, (_, value) => (typeof value === "bigint" ? `${value}` : value), 1)}\n`;

/** SHA-256 of a file's exact contents. */
export const hashOf = (content: string | Uint8Array): Uint8Array =>
  new Uint8Array(hash(typeof content === "string" ? new TextEncoder().encode(content) : content));

export function toAsset(name: string): Asset {
  if (name === "native") return Asset.native();
  const [code, issuer, ...rest] = name.split(":");
  if (!code || !issuer || rest.length || !StrKey.isValidEd25519PublicKey(issuer)) {
    throw new TableError(`"${name}" is not an asset. Write it as CODE:ISSUER, or native.`);
  }
  return new Asset(code, issuer);
}

/** A classic account (G...) or a contract (C...). A muxed address would hide a repeated person. */
export function toAddress(text: string): string {
  if (StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text)) return text;
  if (StrKey.isValidMed25519PublicKey(text)) {
    throw new TableError(`${text} is a muxed address. Use the G... address behind it.`);
  }
  throw new TableError(`"${text}" is not a Stellar address.`);
}

/** What a row needs to reach the share round one gave to others. */
export function catchUp(owed: bigint, prior: bigint, roundOne: AssetTable["roundOne"]): bigint {
  const level = (owed * roundOne.paid) / roundOne.of;
  return level > prior ? level - prior : 0n;
}

type Json = Record<string, unknown>;

/** The largest amount a Stellar balance can hold. */
const MAX = 2n ** 63n - 1n;

function whole(value: unknown, what: string): bigint {
  if (typeof value !== "string" || !/^\d{1,19}$/.test(value)) {
    throw new TableError(`${what} must be a whole number in quotes, not ${JSON.stringify(value)}.`);
  }
  const number = BigInt(value);
  if (number > MAX) throw new TableError(`${what} is more than a Stellar balance can hold.`);
  return number;
}

function list(value: unknown, what: string): Json[] {
  if (!Array.isArray(value)) throw new TableError(`${what} must be a list.`);
  return value;
}

function parseAsset({ asset, roundOne, rows }: Json): AssetTable {
  const name = String(asset);
  toAsset(name);
  const { paid, of } = (roundOne ?? {}) as Json;
  const share = {
    paid: whole(paid, `roundOne.paid for ${name}`),
    of: whole(of, `roundOne.of for ${name}`),
  };
  if (share.of === 0n || share.paid > share.of) {
    throw new TableError(`roundOne for ${name} must be a share between 0 and 1.`);
  }
  return {
    asset: name,
    roundOne: share,
    rows: list(rows, `rows for ${name}`).map((row) => ({
      claimant: toAddress(String(row.claimant)),
      payTo: toAddress(String(row.payTo)),
      owed: whole(row.owed, `owed for ${row.claimant}`),
      prior: whole(row.prior, `prior for ${row.claimant}`),
      catchUp: whole(row.catchUp, `catchUp for ${row.claimant}`),
    })),
  };
}

/** Words from a stranger's file. Control characters and changes of direction can hide or fake text. */
function words(value: unknown): string {
  const text = String(value);
  if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text)) {
    throw new TableError(
      "The file has hidden characters in its words, so it may show something else.",
    );
  }
  return text;
}

export function parseTable(text: string): TableFile {
  const file: Json = JSON.parse(text);
  if (file.network !== "public" && file.network !== "testnet") {
    throw new TableError(`The network must be "public" or "testnet".`);
  }
  return {
    name: words(file.name),
    network: file.network,
    sources: list(file.sources, "sources").map(words),
    excluded: list(file.excluded, "excluded").map(({ asset, claimant, reason }) => {
      if (!reason) throw new TableError(`${claimant} is left out without a reason.`);
      return { asset: words(asset), claimant: words(claimant), reason: words(reason) };
    }),
    assets: list(file.assets, "assets").map(parseAsset),
  };
}

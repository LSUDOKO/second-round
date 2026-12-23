// The site's first page uses this file, so it must not import the Stellar SDK.

/** A problem in a file that the person who gave it can fix. */
export class TableError extends Error {}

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

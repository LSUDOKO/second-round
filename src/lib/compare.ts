import type { TableFile } from "./file";
import type { Row } from "./table";

/** What a new version of a table means for one person and asset. Amounts are the whole debt. */
export type Change = {
  asset: string;
  claimant: string;
  kind: "added" | "removed" | "changed";
  before?: Row;
  after?: Row;
};

/**
 * Everyone whose line differs between two versions of a table. The lead can replace a table until
 * it locks, and each version has its own hash, so two published files show exactly what changed.
 */
export function compare(before: TableFile, after: TableFile): Change[] {
  const rows = (table: TableFile) =>
    new Map(
      table.assets.flatMap(({ asset, rows }) =>
        rows.map((row) => [`${asset} ${row.claimant}`, { asset, row }] as const),
      ),
    );
  const [old, now] = [rows(before), rows(after)];
  return [...new Set([...old.keys(), ...now.keys()])].flatMap((key): Change[] => {
    const [was, is] = [old.get(key), now.get(key)];
    const { asset, row } = (was ?? is) as { asset: string; row: Row };
    const about = { asset, claimant: row.claimant, before: was?.row, after: is?.row };
    if (!is) return [{ ...about, kind: "removed" }];
    if (!was) return [{ ...about, kind: "added" }];
    return same(was.row, is.row) ? [] : [{ ...about, kind: "changed" }];
  });
}

const same = (a: Row, b: Row) =>
  a.payTo === b.payTo && a.owed === b.owed && a.prior === b.prior && a.catchUp === b.catchUp;

/** One change in plain words, for someone who does not know the file. */
export function describeChange({ kind, before, after }: Change, show: (units: bigint) => string) {
  if (kind === "added" && after) return `was added, and is owed ${show(after.owed - after.prior)}`;
  if (kind === "removed" && before) {
    return `was removed, and was owed ${show(before.owed - before.prior)}`;
  }
  if (!before || !after) return "";
  const said = (what: string, from: bigint, to: bigint) =>
    from === to ? [] : [`${what} ${show(from)} before and ${show(to)} now`];
  return [
    ...said("is owed", before.owed, after.owed),
    ...said("counts as already paid", before.prior, after.prior),
    ...said("gets a catch-up of", before.catchUp, after.catchUp),
    ...(before.payTo === after.payTo
      ? []
      : [`is paid at ${after.payTo} instead of ${before.payTo}`]),
  ].join(", ");
}

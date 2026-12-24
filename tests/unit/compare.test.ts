import { expect, test } from "bun:test";
import { compare, describeChange } from "../../src/lib/compare";
import type { TableFile } from "../../src/lib/file";

const row = (claimant: string, owed: bigint, payTo = claimant) => ({
  claimant,
  payTo,
  owed,
  prior: 0n,
  catchUp: 0n,
});
const table = (...rows: ReturnType<typeof row>[]): TableFile => ({
  name: "",
  network: "testnet",
  sources: [],
  excluded: [],
  assets: [{ asset: "MOCK:G", roundOne: { paid: 0n, of: 1n }, rows }],
});

test("a new version shows who was added, removed or changed", () => {
  const before = table(row("ANA", 5n), row("BEN", 5n), row("CAM", 5n), row("DEE", 5n));
  const after = table(row("DEE", 5n), row("ANA", 7n), row("BEN", 5n, "EVE"), row("FAY", 9n));
  const said = compare(before, after).map(
    (change) => `${change.claimant} ${describeChange(change, String)}`,
  );
  expect(said).toEqual([
    "ANA is owed 5 before and 7 now",
    "BEN is paid at EVE instead of BEN",
    "CAM was removed, and was owed 5",
    "FAY was added, and is owed 9",
  ]);
  expect(compare(before, before)).toEqual([]);
});

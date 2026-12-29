import { expect, test } from "bun:test";
import { toUnits } from "../../src/lib/amount";
import { parseTable, toJson } from "../../src/lib/file";
import { pilot } from "../../src/lib/pilot";

const snapshot = await Bun.file("docs/comet-rehearsal.json").json();
const text = await Bun.file("data/comet/table.json").text();
const csv = await Bun.file("data/comet/debts.csv").text();

test("the public rehearsal accounts for every unit without listing recipients", () => {
  const report = pilot(text, csv);
  expect(report).toEqual(snapshot);
  expect(report.claimantAddresses).toBe(574);
  expect(report.payoutAddresses).toBe(571);
  expect(report.exclusionsToReview).toBe(53);
  expect(report.assets.map((a) => [a.rows, a.destinations, a.outstanding])).toEqual([
    [570, 568, "35989916.2146894"],
    [488, 487, "474755.6317502"],
  ]);
  for (const asset of report.assets) {
    let cash = 0n;
    let debt = toUnits(asset.outstanding);
    for (const round of asset.rounds) {
      cash += toUnits(round.deposit) - toUnits(round.payout);
      debt -= toUnits(round.payout);
      expect(cash).toBe(toUnits(round.roundingBalance));
      expect(debt).toBe(toUnits(round.remainingDebt));
    }
    expect([cash, debt]).toEqual([0n, 0n]);
  }
  const json = JSON.stringify(report);
  for (const asset of parseTable(text).assets) {
    for (const row of asset.rows) {
      expect(json).not.toContain(row.claimant);
      expect(json).not.toContain(row.payTo);
    }
  }
  expect(json).not.toContain("R-NOSIGNER");
});
test("the pilot rejects a missing row and incorrect prior payment", () => {
  const file = parseTable(text);
  file.assets[0]?.rows.pop();
  expect(() => pilot(toJson(file), csv)).toThrow("source discrepancies");
  const first = csv.split("\n")[1];
  if (!first) throw new Error("No source");
  expect(() => pilot(text, csv.replace(first, first.replace(/,[^,]+$/, ",0")))).toThrow(
    "source discrepancies",
  );
});
test("a single smallest unit stays unpaid until the final deposit", () => {
  const file = parseTable(text);
  const [asset] = file.assets;
  const row = asset?.rows[0];
  if (!asset || !row) throw new Error("No row");
  file.assets = [
    {
      asset: asset.asset,
      rows: [{ ...row, owed: 1n, prior: 0n, catchUp: 0n }],
      roundOne: { paid: 0n, of: 1n },
    },
  ];
  file.excluded = [];
  const source = `asset,claimant,pay_to,owed,paid\n${asset.asset},${row.claimant},${row.payTo},0.0000001,0`;
  expect(pilot(toJson(file), source).assets[0]?.rounds.map((r) => r.payout)).toEqual([
    "0",
    "0",
    "0.0000001",
  ]);
});

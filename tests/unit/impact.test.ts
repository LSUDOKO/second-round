import { expect, test } from "bun:test";
import { StrKey } from "@stellar/stellar-sdk";
import { toUnits } from "../../src/lib/amount";
import { parseTable, type TableFile, toJson } from "../../src/lib/file";
import { impact } from "../../src/lib/impact";
import { matchesSummary, summary } from "../../src/lib/summary";
import { shares } from "../../src/reference/calculator";

const before = await Bun.file("fixtures/impact/before.json").text();
const after = await Bun.file("fixtures/impact/after.json").text();
const different = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 88));

function edit(change: (file: TableFile) => void) {
  const file = parseTable(before);
  change(file);
  return toJson(file);
}

test("same money, two edits, three affected claimants", () => {
  const report = impact(before, after);
  expect(report.changes.map((c) => c.kind)).toEqual(["changed", "removed"]);
  const scenarios = report.assets[0]?.scenarios;
  expect(scenarios?.[0]?.payouts).toEqual([]);
  expect(scenarios?.[1]).toMatchObject({
    deposit: "75",
    indirect: 1,
    roundingBefore: "0.0000002",
    roundingAfter: "0.0000001",
  });
  expect(scenarios?.[1]?.payouts.find((p) => p.unchangedRow)).toMatchObject({
    before: "51.6666666",
    after: "59.090909",
  });
  expect(scenarios?.[1]?.payouts.length).toBe(3);
});

test("every example allocation agrees with the independent calculator in both directions", () => {
  for (const [old, next] of [
    [before, after],
    [after, before],
  ] as const) {
    for (const asset of impact(old, next).assets) {
      for (const s of asset.scenarios) {
        for (const [source, key] of [
          [old, "before"],
          [next, "after"],
        ] as const) {
          const input = JSON.parse(source);
          const deposit = toUnits(s.deposit);
          const amounts = shares(input, asset.asset, deposit);
          const sum = amounts.reduce((a, b) => a + b, 0n);
          expect(deposit - sum).toBe(
            toUnits(key === "before" ? s.roundingBefore : s.roundingAfter),
          );
          for (const p of s.payouts) {
            const index = input.assets[0].rows.findIndex(
              (r: { claimant: string }) => r.claimant === p.claimant,
            );
            expect(toUnits(p[key])).toBe(amounts[index] ?? 0n);
          }
        }
      }
    }
  }
});

test("a redirected destination is flagged even with identical amounts", () => {
  const other = edit((f) => {
    const row = f.assets[0]?.rows[0];
    if (row) row.payTo = different;
  });
  const report = impact(before, other);
  expect(report.changes[0]?.redirected).toBe(true);
  expect(report.changes[0]?.text).toContain(different);
  expect(report.assets[0]?.scenarios.every((s) => !s.payouts.length)).toBe(true);
  expect(summary(report).counts.redirected).toBe(1);
});

test("the aggregate export excludes rows, names, destinations, and reason text", () => {
  const report = impact(
    before,
    edit((f) => {
      f.name = "private case";
      f.sources.push("private source");
      f.excluded.push({ asset: "native", claimant: different, reason: "private reason" });
      const row = f.assets[0]?.rows[0];
      if (row) row.payTo = different;
    }),
  );
  const data = summary(report);
  expect(data).toMatchObject({ nameChanged: true, sourcesChanged: true, exclusionsChanged: true });
  const text = JSON.stringify(data);
  expect(text).not.toContain("private");
  expect(text).not.toContain(different);
  for (const row of parseTable(before).assets[0]?.rows ?? []) {
    expect(text).not.toContain(row.claimant);
    expect(text).not.toContain(row.payTo);
  }
});

test("rows can move without changing entitlements, but the file hash changes", () => {
  const report = impact(
    before,
    edit((f) => f.assets[0]?.rows.reverse()),
  );
  expect(report.beforeHash).not.toBe(report.afterHash);
  expect(report.changes).toHaveLength(0);
  expect(report.assets[0]?.scenarios.flatMap((s) => s.payouts)).toEqual([]);
});

test("rejects ambiguous identities, incorrect catch-up, and a changed issuer or network", () => {
  const duplicate = edit((f) => {
    const a = f.assets[0];
    const row = a?.rows[0];
    if (row) a?.rows.push(row);
  });
  expect(() => impact(before, duplicate)).toThrow("twice");
  const wrong = edit((f) => {
    const row = f.assets[0]?.rows[0];
    if (row) row.catchUp = 1n;
  });
  expect(() => impact(before, wrong)).toThrow("catch-up");
  const issuer = edit((f) => {
    const a = f.assets[0];
    if (a) a.asset = `MOCK:${different}`;
  });
  expect(() => impact(before, issuer)).toThrow("issuers");
  expect(() =>
    impact(
      before,
      edit((f) => {
        f.network = "public";
      }),
    ),
  ).toThrow("networks");
});

test("a one-unit difference above Number.MAX_SAFE_INTEGER stays visible", () => {
  const tiny = (amount: bigint) =>
    edit((f) => {
      const pool = f.assets[0];
      const row = pool?.rows[0];
      if (pool && row) {
        pool.rows = [{ ...row, owed: amount, prior: 0n, catchUp: 0n }];
        pool.roundOne = { paid: 0n, of: 1n };
      }
    });
  const result = impact(tiny(9007199254740993n), tiny(9007199254740994n));
  expect(result.assets[0]?.scenarios[2]?.deposit).toBe("900719925.4740993");
  expect(result.assets[0]?.owedAfter).toBe("900719925.4740994");
});

test("a reviewer export binds the exact old and new files and the calculated outcomes", () => {
  const report = impact(before, after);
  const saved = JSON.stringify(summary(report), null, 2);
  expect(matchesSummary(report, saved.replaceAll("\n", "\r\n"))).toBe(true);
  expect(matchesSummary(impact(after, before), saved)).toBe(false);
  expect(matchesSummary(impact(before, after.trim()), saved)).toBe(false);
  expect(matchesSummary(report, saved.replace('"changedPayouts": 3', '"changedPayouts": 4'))).toBe(
    false,
  );
  expect(matchesSummary(report, "{}")).toBe(false);
});

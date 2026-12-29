import { fromUnits, TableError } from "./amount";
import { compare, describeChange } from "./compare";
import { type AssetTable, catchUp, hashOf, parseTable, type TableFile, toAsset } from "./file";
import { due } from "./rule";
import { buildTable } from "./table";

const digest = (text: string) =>
  Array.from(hashOf(text), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Network and asset order are part of a repayment. Never join by ticker alone. */
function validate(file: TableFile) {
  const ids = new Set(file.assets.map((a) => a.asset));
  if (!ids.size || ids.size !== file.assets.length)
    throw new TableError("Use one table per asset.");
  for (const { asset, rows, roundOne } of file.assets) {
    const issuer = toAsset(asset).getIssuer();
    const seen = new Set<string>();
    for (const row of rows) {
      if (seen.has(row.claimant)) throw new TableError("A claimant occurs twice for one asset.");
      seen.add(row.claimant);
      if (issuer && row.payTo === issuer) throw new TableError("A payment goes to its own issuer.");
      if (row.catchUp !== catchUp(row.owed, row.prior, roundOne)) {
        throw new TableError("A row has the wrong catch-up. Check the table against its records.");
      }
    }
  }
}

function amounts(before: AssetTable, after: AssetTable, changes: Set<string>) {
  const old = buildTable(before.rows).table;
  const next = buildTable(after.rows).table;
  // biome-ignore lint/complexity/useMathMinMax: Math.min cannot take bigint values.
  const limit = old.owed < next.owed ? old.owed : next.owed;
  const was = new Map(before.rows.map((row) => [row.claimant, row]));
  const now = new Map(after.rows.map((row) => [row.claimant, row]));
  const people = new Set([...was.keys(), ...now.keys()]);
  const ratesChanged =
    before.roundOne.paid * after.roundOne.of !== after.roundOne.paid * before.roundOne.of;
  const scenarios = [25, 50, 100].map((percent) => {
    // Use exactly the same money in both versions, even when the debt changes.
    const deposit = (limit * BigInt(percent)) / 100n;
    let leftBefore = deposit;
    let leftAfter = deposit;
    const payouts = [];
    for (const claimant of people) {
      const a = was.get(claimant);
      const b = now.get(claimant);
      const first = a ? due(old, a, deposit) : 0n;
      const second = b ? due(next, b, deposit) : 0n;
      leftBefore -= first;
      leftAfter -= second;
      if (first !== second)
        payouts.push({
          claimant,
          before: fromUnits(first),
          after: fromUnits(second),
          unchangedRow: !changes.has(claimant),
        });
    }
    if (leftBefore < 0n || leftAfter < 0n) throw new Error("Payout exceeds the deposit.");
    return {
      percent,
      deposit: fromUnits(deposit),
      roundingBefore: fromUnits(leftBefore),
      roundingAfter: fromUnits(leftAfter),
      indirect: payouts.filter((p) => p.unchangedRow).length,
      payouts,
    };
  });
  return {
    asset: before.asset,
    owedBefore: fromUnits(old.owed),
    owedAfter: fromUnits(next.owed),
    ratesChanged,
    scenarios,
  };
}

export function impact(beforeText: string, afterText: string) {
  const before = parseTable(beforeText);
  const after = parseTable(afterText);
  if (before.network !== after.network)
    throw new TableError("These tables use different networks.");
  validate(before);
  validate(after);
  if (
    before.assets.length !== after.assets.length ||
    before.assets.some((a, i) => a.asset !== after.assets[i]?.asset)
  ) {
    throw new TableError(
      "Replacement requires the same assets, issuers and order. Check both files.",
    );
  }
  const rows = compare(before, after);
  const changes = rows.map((change) => ({
    asset: change.asset,
    claimant: change.claimant,
    kind: change.kind,
    redirected: Boolean(
      change.before && change.after && change.before.payTo !== change.after.payTo,
    ),
    text: describeChange(change, fromUnits),
  }));
  return {
    network: before.network,
    beforeHash: digest(beforeText),
    afterHash: digest(afterText),
    sourcesChanged: JSON.stringify(before.sources) !== JSON.stringify(after.sources),
    exclusionsChanged: JSON.stringify(before.excluded) !== JSON.stringify(after.excluded),
    nameChanged: before.name !== after.name,
    changes,
    assets: before.assets.map((pool, i) => {
      const next = after.assets[i];
      if (!next) throw new Error("Missing replacement pool");
      return amounts(
        pool,
        next,
        new Set(rows.filter((c) => c.asset === pool.asset).map((c) => c.claimant)),
      );
    }),
  };
}

export type Impact = ReturnType<typeof impact>;

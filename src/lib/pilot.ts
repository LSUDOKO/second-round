import { shares } from "../reference/calculator";
import { fromUnits, TableError } from "./amount";
import { problems } from "./check";
import { parseDebts } from "./debts";
import { hashOf, parseTable, toJson } from "./file";
import { due } from "./rule";
import { buildTable } from "./table";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fingerprint = (text: string) => hex(hashOf(text));

/** An aggregate rehearsal. Never include recipient addresses or exclusion reasons in the report. */
export function pilot(text: string, csv: string) {
  const file = parseTable(text);
  if (!file.assets.length) throw new TableError("No assets to rehearse.");
  const issues = problems(file, parseDebts(csv));
  if (issues.length) {
    throw new TableError(
      `${issues.length} source discrepancies. Run check-table locally for details.`,
    );
  }
  const reference = JSON.parse(toJson(file));
  const assets = file.assets.map(({ asset, rows }) => {
    const { table } = buildTable(rows);
    const previous = rows.map(() => 0n);
    let deposited = 0n;
    let delivered = 0n;
    const rounds = [25, 50, 100].map((percent) => {
      const cumulative = (table.owed * BigInt(percent)) / 100n;
      const expected = shares(reference, asset, cumulative);
      const deposit = cumulative - deposited;
      deposited = cumulative;
      let payout = 0n;
      let receiving = 0;
      for (const [i, row] of rows.entries()) {
        const total = due(table, row, cumulative);
        const delta = total - (previous[i] ?? 0n);
        if (total !== expected[i] || delta < 0n || total > row.owed - row.prior) {
          throw new Error("Allocation disagreement or payment outside the debt.");
        }
        previous[i] = total;
        payout += delta;
        if (delta > 0n) receiving++;
      }
      delivered += payout;
      if (delivered > deposited || (percent === 100 && delivered !== table.owed)) {
        throw new Error("Payments do not reconcile.");
      }
      return {
        percent,
        deposit: fromUnits(deposit),
        payout: fromUnits(payout),
        receivingRows: receiving,
        roundingBalance: fromUnits(deposited - delivered),
        remainingDebt: fromUnits(table.owed - delivered),
      };
    });
    return {
      asset,
      root: hex(table.root),
      rows: rows.length,
      destinations: new Set(rows.map((r) => r.payTo)).size,
      outstanding: fromUnits(table.owed),
      catchUp: fromUnits(table.catchUp),
      catchUpRows: rows.filter((r) => r.catchUp > 0n).length,
      rounds,
    };
  });
  return {
    mode: "Offline projection assuming every transfer succeeds. No funds moved.",
    network: file.network,
    tableSha256: fingerprint(text),
    sourceSha256: fingerprint(csv),
    claimantAddresses: new Set(file.assets.flatMap((a) => a.rows.map((r) => r.claimant))).size,
    payoutAddresses: new Set(file.assets.flatMap((a) => a.rows.map((r) => r.payTo))).size,
    exclusionsToReview: file.excluded.length,
    assets,
  };
}

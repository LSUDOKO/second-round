import type { Impact } from "./impact";

/** Allowlist aggregate fields. Never copy source strings, exclusion reasons or claimant rows. */
export function summary(report: Impact) {
  const counts = { added: 0, removed: 0, changed: 0, redirected: 0 };
  for (const row of report.changes) {
    counts[row.kind]++;
    if (row.redirected) counts.redirected++;
  }
  return {
    purpose: "Proposed table comparison. Hypothetical deposits only. No payment or approval.",
    network: report.network,
    beforeHash: report.beforeHash,
    afterHash: report.afterHash,
    sourcesChanged: report.sourcesChanged,
    exclusionsChanged: report.exclusionsChanged,
    nameChanged: report.nameChanged,
    counts,
    assets: report.assets.map((asset) => ({
      asset: asset.asset,
      owedBefore: asset.owedBefore,
      owedAfter: asset.owedAfter,
      ratesChanged: asset.ratesChanged,
      scenarios: asset.scenarios.map((s) => ({
        deposit: s.deposit,
        changedPayouts: s.payouts.length,
        unchangedRowsAffected: s.indirect,
        roundingBefore: s.roundingBefore,
        roundingAfter: s.roundingAfter,
      })),
    })),
  };
}

/** Compare only exports we generate. Do not execute or display anything from the other file. */
export function matchesSummary(report: Impact, text: string) {
  return text.replaceAll("\r\n", "\n").trim() === JSON.stringify(summary(report), null, 2);
}

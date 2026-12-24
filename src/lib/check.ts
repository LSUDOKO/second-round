import type { Debt } from "./debts";
import { type AssetTable, catchUp, type TableFile, toAsset } from "./file";

/** Someone the table leaves out on purpose. `unpaid` is missing if the source does not list them. */
export type LeftOut = { code: string; claimant: string; unpaid?: bigint; reason: string };

/** A lead could hide a debt behind any reason, so these must be read, not only counted. */
export const leftOut = (file: TableFile, debts: Debt[]): LeftOut[] =>
  file.excluded.map(({ asset, claimant, reason }) => {
    const debt = debts.find((d) => d.asset === asset && d.claimant === claimant);
    return {
      code: asset.split(":")[0] ?? asset,
      claimant,
      unpaid: debt && debt.owed - debt.paid,
      reason,
    };
  });

/**
 * Whether the source supports the share that the table says round one reached. The lead writes that
 * share, and every catch-up follows from it. Set too low, it takes money from the people who were
 * skipped, and every row still agrees with it.
 */
function shareProblem(roundOne: AssetTable["roundOne"], debts: Debt[]): string | undefined {
  // The payer may have rounded either way.
  const past = debts.map(({ owed, paid }) => paid - (owed * roundOne.paid) / roundOne.of);
  const above = past.filter((units) => units > 1n).length;
  const share = `${Number((roundOne.paid * 10_000n) / roundOne.of) / 100}%`;
  if (above > 0) {
    const people = above === 1 ? "1 person was" : `${above} people were`;
    return `${people} paid more than the ${share} that round one is said to have reached`;
  }
  if (debts.length > 0 && past.every((units) => units < -1n)) {
    return `nobody was paid the ${share} that round one is said to have reached`;
  }
}

/**
 * Everything wrong with a published table that the contract cannot see.
 * The contract knows that rows belong to the table. Only this knows whether they should.
 */
export function problems(file: TableFile, debts: Debt[]): string[] {
  const found: string[] = [];
  const excluded = new Set(file.excluded.map((e) => `${e.asset} ${e.claimant}`));

  const listed = new Set(file.assets.map((a) => a.asset));
  if (listed.size !== file.assets.length) found.push("An asset is in the table twice");
  for (const asset of new Set(debts.map((d) => d.asset))) {
    if (!listed.has(asset)) found.push(`${asset} is in the source but not in the table`);
  }

  for (const { asset, roundOne, rows } of file.assets) {
    const issuer = toAsset(asset).getIssuer();
    const code = asset.split(":")[0];
    const owedTo = new Map<string, Debt>();
    for (const debt of debts.filter((d) => d.asset === asset)) {
      if (owedTo.has(debt.claimant)) found.push(`${code}: ${debt.claimant} is in the source twice`);
      owedTo.set(debt.claimant, debt);
    }
    const counted = [...owedTo.values()].filter((d) => !excluded.has(`${asset} ${d.claimant}`));
    const share = shareProblem(roundOne, counted);
    if (share) found.push(`${code}: ${share}`);

    const seen = new Set<string>();
    for (const row of rows) {
      const say = (problem: string) => found.push(`${code}: ${row.claimant} ${problem}`);
      if (seen.has(row.claimant)) say("is in the table twice");
      seen.add(row.claimant);
      if (row.payTo === issuer) say("would be paid at the issuer, which destroys the tokens");
      if (row.catchUp !== catchUp(row.owed, row.prior, roundOne)) say("has the wrong catch-up");

      const debt = owedTo.get(row.claimant);
      if (!debt) {
        say("is not in the source");
        continue;
      }
      if (excluded.has(`${asset} ${row.claimant}`)) say("is both listed and excluded");
      if (debt.payTo !== row.payTo) say("is paid at a different address than the source says");
      if (debt.owed !== row.owed) say("is owed a different amount in the source");
      if (debt.paid !== row.prior) say("was already paid a different amount in the source");
    }
    for (const { claimant, owed, paid } of owedTo.values()) {
      if (owed > paid && !seen.has(claimant) && !excluded.has(`${asset} ${claimant}`)) {
        found.push(`${code}: ${claimant} is owed money but is missing, with no reason given`);
      }
    }
  }
  return found;
}

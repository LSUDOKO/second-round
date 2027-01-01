# Rehearse a partial recovery

**Goal:** let a recovery lead and a second reviewer decide whether they agree on the table before anybody publishes it. No signing key, live balance, network request or payment is needed after installing dependencies for the offline exercise.

If the first payout includes several claimants sharing a destination, [check the prior credits](RECONCILE.md) first. The rehearsal below assumes the input history is correct.

## Start with a known case

From the repository root with Bun 1.4.4 installed, run the following commands.

```bash
bun install --frozen-lockfile
bun run pilot > rehearsal.json
diff -u docs/comet-rehearsal.json rehearsal.json
```

An empty diff means the local projection matches the [saved report](comet-rehearsal.json). The default input is the committed public Comet snapshot. The network field identifies the source data. This command cannot submit a transaction.

For a visual review, run `bun run build && bun run preview`, open [Check a table](http://localhost:4180/check/), choose **Check the real Comet table** and expand each asset. Download the rehearsal report to compare with the CLI. The separate **Read the accounts** action contacts Stellar and checks whether recipients can receive funds now.

## A small exercise with a known answer

```bash
bun run build-table examples/incident.json examples/debts.csv practice.json
bun run pilot practice.json examples/debts.csv
```

Three people were owed 100 MOCK each. Two got 40 and one got nothing. The first 40 of new money goes to the person who missed out. The next 15 splits equally, so a deposit of 55 pays 5, 5 and 45.

| Cumulative funding | Deposit | Payout in this round | Held for rounding | Still owed |
|---|---:|---:|---:|---:|
| 25% | 55 | 55 | 0 | 165 |
| 50% | 55 | 54.9999999 | 0.0000001 | 110.0000001 |
| 100% | 110 | 110.0000001 | 0 | 0 |

The last payout can exceed the last deposit because the earlier remainder is still available. Each checkpoint rounds cumulative funding down to seven decimals. The [client rule](../src/lib/rule.ts) and [independent calculator](../src/reference/calculator.ts) must agree for every row at every checkpoint. The report assumes all transfers succeed. It does not check network capacity, fees, token permissions or recipient access.

## Have a second person challenge the table

1. **Lead.** Use a synthetic or approved public copy of the case. Build the proposed table from a working copy. Give the reviewer a separate, authoritative CSV, including prior payments, and the proposed JSON. Never share a seed phrase.
2. **Reviewer.** Run `bun run pilot proposed.json approved.csv`. Compare both hashes with the files the parties approved. Check each issuer and root. Inspect every exclusion with `bun run check-table proposed.json approved.csv`. A match cannot detect an omission shared by both inputs.
3. **Negative control.** On the local check page choose **Check an example with mistakes**. Find the omitted claimant, altered amount and changed destination. The report must disappear. On a disposable copy of your own table, remove a row without adding an exclusion. Recheck against the original CSV. Expect a nonzero CLI exit.
4. **Correction.** Restore the missing row from the authoritative records. Run `bun run compare-tables proposed.json corrected.json`. Both people should be able to explain each change. Repeat the source check and rehearsal.
5. **Independent review.** [Compare two versions at equal funding](REPLACEMENT.md). Ask the reviewer to identify an affected claimant whose row did not change. Exchange an aggregate summary, reverse the files and confirm that verification fails. Record whether either person needed help.
6. **Decision.** Stop if the source is disputed, an exclusion is unexplained, a destination is unconfirmed, or a later payment can change a debt. If the exercise passes, move to the [testnet runbook](RUNBOOK.md). Keep the table and source copies independently available.

The aggregate JSON omits claimant rows and exclusion reasons. It still exposes asset IDs, totals, counts, hashes and roots. Keep it private unless disclosure is authorized. Detailed checks can print addresses. Keep those logs local.

## Record the outcome

| Measure | Usual process | Second Round |
|---|---|---|
| Minutes from receipt of records to independent agreement | | |
| Wrong destinations, omitted claims and amount errors found | | |
| Manual edits and questions requiring the author | | |
| Unexplained balance at full funding | | |
| Can the reviewer explain when to cancel? | | |
| Would the team repeat this exercise? Why? | | |

Record the date, commit, roles, input versions, unresolved issues and permission to publish separately. Report actual timings and failures. This blank worksheet is a study plan. No outside pilot has been completed by the project.

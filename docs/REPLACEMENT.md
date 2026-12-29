# Who is affected by a corrected repayment table?

A claimant asks whether they still need to check a replacement if their own row stayed the same. **Yes.** The contract divides each deposit across the whole pool. Removing a debt changes the denominator. Changing a payout address can redirect the money even when every amount stays the same.

The comparison answers two separate questions. Which records changed? Who would receive a different amount if the same money came back?

## A reproducible example

Run these commands from a checkout after `bun install --frozen-lockfile`.

```bash
bun run impact
bun run impact --summary > review.json
bun run impact --verify review.json
```

Or run `bun run build && bun run preview`, open [Check a table](http://localhost:4180/check/) and choose **Compare an example**. Select 50% and search for `GABQGA`. The unchanged claimant still appears.

[Before](../fixtures/impact/before.json), three claimants each lost 100 MOCK. The first two already received 40. [After](../fixtures/impact/after.json), the first entitlement drops to 90 and the second row disappears. This deliberately questionable proposal tests whether a reviewer can spot who benefits. It is not an approved correction.

| At a deposit of 75 MOCK | Before | After | Record |
|---|---:|---:|---|
| First claimant | 11.6666666 | 15.9090909 | Debt reduced |
| Second claimant | 11.6666666 | 0 | Removed |
| Third claimant | 51.6666666 | 59.090909 | Unchanged |
| Rounding balance | 0.0000002 | 0.0000001 | Carried into later distributions |
| Total | 75 | 75 | Same deposit |

The third claimant gets the first 40 in both versions. The remaining 35 was split three ways. The proposed split is now 50 to 60. The third claimant receives 40 plus 35 × 60 / 110, rounded down to seven decimals.

Try 25%. All 37.5 MOCK goes to the third claimant in both versions. No payout differs at this deposit, although two records still changed. A single small rehearsal could have missed the effect.

## Review a real proposal offline

1. Obtain the exact currently published JSON and the proposed JSON. Keep the approved records separately. Confirm both issuer addresses with the recovery lead.
2. Check the proposal against the authoritative records. Resolve exclusions and verify changed destinations through an established channel. Never accept a destination just because the submitted file names it.
3. Have a reviewer independently produce a summary from the same two files. Exchange it over a trusted channel. Verify it on a separate checkout before a lead signs.

```bash
bun run check-table proposed.json approved.csv
bun run impact current.json proposed.json
bun run impact --summary current.json proposed.json > review.json
bun run impact --verify review.json current.json proposed.json
```

**Negative control.** Reverse the last two paths on the verification command. It should exit with status 1. A changed amount, file hash or report field also fails. Use the original export. The comparison tolerates Windows line endings and outer whitespace in the summary, but preserves the exact hashes of the two input tables.

The browser accepts the same summary. On the lead page, selecting a file starts a preview. If you supply a mismatched summary, the replace button stays disabled while that mismatch is present. Only the explicit replacement button starts the wallet flow. The client checks the current table against the contract and rechecks the lock time before requesting the replacement transaction. Verify the final transaction and new deadline separately. The preflight cannot prevent a concurrent update after the read.

**Scope.** This check is optional client-side coordination. It does not authenticate the reviewer, collect a second signature, decide who is entitled, pause the lock or bind other clients. A lead retains the authority defined by the contract. If the table is already locked, it cannot be replaced. If review cannot finish before lock, see [the cancellation procedure](RUNBOOK.md#3-publish).

## How to read the reports

- Each asset is identified by code and issuer, or native XLM. Comparisons require the same network and ordered assets. Duplicate claimants within one asset, invalid catch-up amounts and payments to the issuer stop the calculation.
- Each scenario independently models 25%, 50% or 100% of the **smaller** outstanding total. These percentages do not represent sequential deposits. A larger pool can still have unpaid debts at 100%. Zero after rounding is possible for very small debts.
- The [calculation](../src/lib/impact.ts) uses the client's cumulative payout rule with integer amounts. The [tests](../tests/unit/impact.test.ts) check the example against the independent calculator in both directions. Delivery failures, fees and later deposits are outside the model.
- The detailed JSON contains claimant identities and amounts. Keep it within the review team. The [summary](../src/lib/summary.ts) omits claimant rows, case names and free text. It still reveals asset issuers, counts, file hashes and totals. Small groups may be identifiable.
- A changed file hash can result from row order or formatting. Check metadata, prior-payment assumptions and exclusions even if no individual amount changes. Use `bun run compare-tables` for a direct row comparison when incompatible inputs prevent a projection.

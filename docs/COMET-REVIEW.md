# A 15-minute review for a Stellar recovery operator

**Could you approve the prior payments in this example?** Two claimants share a destination. A later distribution needs their individual payment histories, but Stellar records the transfers to the destination.

This desk exercise uses public historical records. No installation, wallet, private information or payment is required. Try the decision before reading the [answer for one transfer](../README.md#market-fit-25-points). The [offline reviewer](RECONCILE.md) shows what changes when that decision is applied and what remains unresolved.

## 1. Inspect one payment · 5 minutes

The [published Comet allocation](https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/out/entitlements-64112319.csv) keeps an original claimant and a separate payment destination after an account merge. See [R-MERGED](https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/RULES.md#r-merged).

On October 23, 2026, [one payment of 23.7928999 USDC](https://horizon.stellar.org/operations/279597818305413121) went to the address starting with GBM5OQ. Search for that prefix in the source CSV. The planned amounts below come from the two rows with that destination. The second claimant's planned amount was less than 0.01 USDC.

| Prior payment in USDC | GBM5OQ… | GDMKNQ… | Total |
|---|---:|---:|---:|
| Published plan before any minimum | 23.7928999 | 0.0000382 | 23.7929381 |
| A. Credit only the planned amount matching the observed transfer | 23.7928999 | 0 | 23.7928999 |
| B. Divide the transfer in proportion to the two entitlements | 23.7928616 | 0.0000383 | 23.7928999 |

Both A and B reconcile to the ledger. They assign different amounts to the original claimants. **Which record should a later payment use?** A third answer is to stop until an operator supplies a signed payment manifest. The difference is small here. The important question is who can authorize the attribution.

## 2. Challenge the assumption · 5 minutes

Second Round currently uses B in its [generic importer](../src/lib/settle.ts). For A, we tested one hypothesis on the original batch. Keep each published `paid_now` amount of at least 0.01 of its asset and compare the full asset ID, destination and exact amount with the October operation records. Preserve duplicate transfers. Count a claimable balance when created, without treating it as proof of collection.

The result matched **506 BLND and 441 USDC operations** in the [saved ledger data](../data/comet/payments.json). This establishes consistency with a possible minimum, not the operator's policy. Other rules could yield the same history. Across all six affected claimant-and-asset rows, the largest amount shifted within each pair was as follows.

| Shared destination | Operation evidence | Amount assigned differently |
|---|---|---:|
| GCFUKA… | [BLND payment](https://horizon.stellar.org/operations/279598836212183042) | 0.0000018 BLND |
| GBM5OQ… | [First BLND payment](https://horizon.stellar.org/operations/279597818305413122) and [second](https://horizon.stellar.org/operations/279600300796071937) | 0.0000001 BLND |
| GBM5OQ… | [USDC payment](https://horizon.stellar.org/operations/279597818305413121) | 0.0000383 USDC |

Every destination total agrees. No missing money is inferred. Do not infer that a second distribution is planned. If your process treats merged positions as one continuing owner, tell us whether separate row attribution would matter at all.

## 3. Record the decision · 5 minutes

Reply privately to the person who invited you. A refusal or a reason this tool would be unnecessary is useful. Please omit beneficiary identities, keys and internal records.

- Which example or operation did you check, and what is your role in the review?
- Which approach would you accept, if either? What evidence or safeguard is missing?
- How long did the review take, and what would your current process do differently?
- Would you repeat this on a synthetic case? What would stop you?

Responses stay private unless you separately authorize quoting or attribution. The project counts a completed exercise only when a reviewer has examined an example and recorded a decision. A contact, meeting acceptance or general expression of interest is insufficient.

### Check the six credits offline

Run `bun run review:comet` after installation. Search the JSON output for `279597818305413121`. It appears twice because two rows share the destination. Count the transfer once. The field `matchesPlannedAmount` compares amounts only. It cannot prove who received credit.

For each flagged row, compare the original claimant, asset, credited amount and operation ID with the operator’s records. Document any skipped position and the reason. If evidence is missing, pause approval of the table. The report does not enforce this step or change the proportional calculation.

### Optional reproduction

From a checkout with Bun installed, run `bun install --frozen-lockfile` and `bun test tests/unit/comet-review.test.ts`. The [checks](../tests/unit/comet-review.test.ts) run offline on the pinned snapshot and do not change the allocation. The [source notes](../data/comet/README.md) describe provenance. The [longer exercise](PILOT.md) covers review of a replacement table.

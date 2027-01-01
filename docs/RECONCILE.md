# Who should get credit for a shared payment?

A treasury may know the amount sent to a wallet without knowing which claimant it covered. This offline check takes a draft debt file, a payment export and the operator's record of individual credits. It flags every transfer to a shared destination within an asset. It never signs a transaction.

## Inspect the public example without installing anything

1. Open the [recorded report](comet-credits.json). The 947 operations include four transfers to addresses shared by claimants for that asset.
2. Compare [operation 279597818305413121](https://horizon.stellar.org/operations/279597818305413121) with the [documented attribution](../README.md#market-fit-25-points) and the [decision file](../examples/comet-credit.json). The report shows the effect on two USDC rows.
3. Find the three BLND operations with `assignedTo` set to `null`. A reviewer still needs a payout register for these. Apparent matches to planned amounts are insufficient.

| Prior USDC credit | Proportional draft | Reviewed assignment |
|---|---:|---:|
| GBM5OQ… | 23.7928616 | 23.7928999 |
| GDMKNQ… | 0.0000383 | 0 |
| Total | 23.7928999 | 23.7928999 |

The amount at stake in this example is tiny. The control matters because a check of destination totals alone accepts both histories. This does not imply missing money. [Source data and accounting assumptions](../data/comet/README.md).

## Reproduce the decision

Install with `bun install --frozen-lockfile` at the repository root. After installation, all steps below run offline.

```sh
bun run reconcile --summary
bun run reconcile data/comet/debts.csv data/comet/payments.json examples/comet-credit.json --summary
```

Both commands **intentionally exit 1** because records are outstanding. The first shows four pending operations. The second shows three and two changed credits. Omit `--summary` to see the individual rows. The [tests](../tests/unit/attribution.test.ts) compare the full output byte for byte with the saved report.

## Finish a fictional case

Three people are owed 100 MOCK each. The first received 40. The other two share an address that received another 40. The draft splits that second payment equally. The practice register assigns all of it to the second person.

```sh
bun run reconcile examples/shared/debts.csv examples/shared/payments.json examples/shared/decisions.json --summary
```

The expected result is zero pending operations and two changed credits. Use a fresh output directory so redirection cannot overwrite your inputs.

```sh
work=$(mktemp -d) &&
bun run reconcile examples/shared/debts.csv examples/shared/payments.json examples/shared/decisions.json --csv > "$work/reviewed.csv" &&
bun run build-table examples/incident.json "$work/reviewed.csv" "$work/table.json" &&
bun run pilot "$work/table.json" "$work/reviewed.csv"
```

The [next-deposit test](../tests/unit/attribution.test.ts) applies the repayment rule to another 40 MOCK. The draft gives 0, 20 and 20. The corrected file gives 0, 0 and 40. Both send the same total to the shared wallet. A correct history matters if the two positions are tracked separately.

## Bring your own records

- Use one network and one approved payment window per run. Check the source accounts, operation history, exclusions and completeness independently. Save files outside the repository. Keep the same asset issuer throughout.
- Start with [debts.csv](../examples/shared/debts.csv), including prior paid amounts, and [payments.json](../examples/shared/payments.json). Use quoted decimal strings with up to seven places and string operation IDs. Direct, claimed and waiting payments count once. Taken-back payments are ignored.
- For each shared operation, record one [decision](../examples/shared/decisions.json) using the exact ID, asset, destination and amount text. Name the original claimant and give a nonempty reference to a record a second person can inspect. Use a local reference code. Never include secrets. If one transfer actually covered several claimants, stop and reconcile separately. This tool supports whole-operation attribution only.
- The reviewer must validate the evidence reference. The program checks consistency only. A fabricated reference or an internally consistent but incomplete export may pass. Credits appear in the change list only once the entire asset and destination group is resolved.
- Exit 0 means the supplied files reconcile. Exit 1 means evidence is missing. Exit 2 means invalid inputs. Only exit 0 produces CSV with `--csv`. Inspect the exit status before consuming output. The detailed report and CSV include addresses. Only `--summary` omits identifiers. Even counts can be sensitive for a small group.
- The existing ledger importer still uses proportional attribution. This optional check gates only its own CSV export. Use the reviewed CSV with a reviewed `roundOne` incident file. Running the ledger importer again would recompute the split. Compare the rebuilt table before approval. No existing contract or saved public table changes.

## A test for the treasury and a second reviewer

Have the lead run the fictional case with and without the register. Ask the reviewer to explain which records are missing, then check the same inputs independently. Repeat with the team's current spreadsheet on an equivalent case. Record elapsed minutes, incorrect credits, unresolved operations and requests for help. Decline rollout if either person accepts the incomplete case or if they cannot reproduce the corrected balances. [Record the outcome privately](PILOT.md#record-the-outcome).

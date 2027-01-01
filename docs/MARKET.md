# Who would use Second Round?

A lending protocol has paid what it recovered in October. An exchange may return another tranche in January. A former contributor still has the spreadsheet, several users have never collected their first payment, and two people share a payout address. **Who can accept the next return without deciding everyone's entitlement again?**

That is the decision Second Round serves. The dates illustrate a scenario. The [Comet records](../data/comet/README.md) document a first payment only. The team has no relationship with the affected protocol, no confirmed pilot and no evidence of willingness to pay.

## The first customer

Start with a Stellar protocol that has **final, public entitlements, at least one partial distribution and a credible path to further recoveries**. A recovery lead can use the checker before deciding whether to deploy anything.

| Participant | What they need | What to show them |
|---|---|---|
| Protocol treasury or governance committee | Approve a payout policy and review what cannot be reversed | Source comparison, exclusions, table hash and the last time to cancel |
| Incident lead and independent reviewer | Agree on prior payments and resolve disputed destinations | The [rehearsal](PILOT.md), change report and objection history |
| Returning exchange or investigator | Return an asset without handling a recipient spreadsheet | A verified repayment address, asset issuer, remaining capacity and receipt |
| Claimant | Check the debt, object before lock and collect without first buying XLM | The lookup, objection and sponsored claim flows in the [runbook](RUNBOOK.md) |
| Wallet or explorer | Display the remaining entitlement without running the incident | [Read-only integration](../README.md#for-wallets-and-explorers) |

The protocol is the likely budget owner. An incident response firm could reuse the workflow across several clients. Both are hypotheses. Victims should not need a subscription to inspect their own debt.

## Evidence of the problem

The [published entitlement file](https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/out/entitlements-64112319.csv) and [recorded October payments](../data/comet/payments.json) answer different questions. The first describes the obligation. The second shows what the payer sent. A claimable balance can count as paid even while its recipient has not collected it.

| Question | Evidence from the saved case | Implication for a lead |
|---|---|---|
| Is there still a balance? | 35,989,916.2146894 BLND and 474,755.6317502 USDC across 1,058 unpaid asset rows | Reconcile assets separately. Adding token amounts together would give a meaningless market size. |
| Is an address a person? | 574 distinct claimant addresses and 571 distinct destinations across both assets | Preserve claimant identity when two rows share a destination. Address counts cannot establish the number of individual users. |
| Does issuing a payment finish the work? | 106 of 113 claimable balances remained open in the December snapshot | Show collection status separately. Do not automatically reissue a balance that can still be claimed. |
| Is the catch-up rule material here? | Only 0.097224 BLND and 0.0775024 USDC of catch-up in the current table | The main value in this case is preserving prior payments. The [take-back scenario](../README.md#the-problem) is hypothetical. |
| What still needs judgment? | 53 listed exclusions | Check the original eligibility policy. Arithmetic cannot establish that a person was fairly excluded. |

Reproduce the counts with `bun run pilot` and [the saved report](comet-rehearsal.json). See [the data notes](../data/comet/README.md) for the claimable balances. The two asset populations overlap. No figure above represents revenue, customers acquired or funds managed by this software.

## A decision the treasury can test

When one claimant challenges a record, the lead needs to know who else should be notified. A row-by-row comparison alone misses changes to other people’s shares. The [replacement exercise](REPLACEMENT.md) gives the lead and reviewer the same proposed correction at three funding levels. The reviewer can send a summary without circulating a second list of claimant addresses.

A useful pilot measure is how many affected claimants the team identifies before signing, including people whose rows stayed the same. Compare their answers using their current process and the new preview. Record time and missed cases. No external improvement has been measured yet.

## When to use something else

| Situation | Practical choice | Trade-off |
|---|---|---|
| One final payout and a trusted sender | Direct transfers, Stellar claimable balances or the [Stellar Disbursement Platform](https://developers.stellar.org/platforms/stellar-disbursement-platform) | Less setup. A new partial recovery still needs allocation and reconciliation. |
| Eligibility or destinations may change every round | A new list per campaign, such as [Merkl](../README.md#a-second-round-done-two-ways) | Retains discretion to correct a list. Recipients must trust each replacement. |
| Fixed public debts and unpredictable deposits from multiple parties | Rehearse Second Round on testnet | One committed allocation rule. The cost is giving up discretionary edits after lock. |
| Private victim identities, unresolved ownership, legal holds or ongoing off-platform payments | Keep the case in a controlled adjudication process | Do not publish personal records or freeze incomplete facts into a contract. |

Stellar makes this a practical place to test the idea. A Soroban contract can track prior payments, a Stellar asset contract can deliver tokens, and a sponsored claim can create an account and trustline in one transaction. The issuer may still freeze or claw back assets. [Design limits](DESIGN.md#known-limits) apply.

## How to measure value without inventing savings

For a team rebuilding one allocation file per recovery, three additional returns require three file approvals. With a fixed table, the team approves one version before lock and reconciles three sets of transfers. **Two fewer allocation approvals** is a workflow comparison under that assumption. Transfers, monitoring, dispute resolution and reporting still cost time.

Measure staff time for both approaches on the same case. Count table preparation, peer review, exception handling, delivery and reconciliation. Separately record transaction fees, XLM reserves, hosting and operational support. A reserve is different from a consumed fee. Use actual receipts and staff rates. Do not extrapolate the [testnet measurements](../README.md#results) into a mainnet price quote.

The first distribution path is an open-source rehearsal during a protocol's incident planning exercise. The [Stellar security standards](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices) give teams a reason to practice restitution before a loss. If multiple teams ask for help, test a fixed fee for integration, training or monitoring. No pricing has been validated.

## From a payment question to a treasury decision

The original checker showed that two allocations could balance. A lead still had to carry the decision back into a spreadsheet. The [new offline workflow](RECONCILE.md) accepts a record for each shared payment, shows what changes and withholds its CSV export when evidence is missing. A protocol can try this before choosing a contract, moving funds or sharing a private register.

| Treasury task | Public replay | What a reviewer can conclude |
|---|---|---|
| Check the first round | [947 operations](../data/comet/payments.json) and [four flagged transfers](comet-credits.json) | Four require an individual attribution decision under this rule. All 947 still require valid source data. |
| Apply one [documented decision](../README.md#market-fit-25-points) | Two USDC credits change. Three BLND transfers remain unresolved. | Ask for the missing records before exporting. A matching amount alone is insufficient. |
| Test a complete register | [Fictional case](RECONCILE.md#finish-a-fictional-case) with three claimants and two destinations | A second person can reproduce the corrected balances and run the repayment rehearsal without a wallet. |

The strongest reason to try this is a disagreement between a payout file and a claimant history. A team that already has a reliable, independently checked operation-to-claimant register may get little benefit. The size of this queue measures how many decisions the rule flags. It says nothing about staff hours saved, willingness to pay or the frequency of disputes in other recoveries.

## A first review without sharing private records

A treasury team can measure the time it takes to resolve the six credits flagged by `bun run review:comet`. Compare manual reconciliation with the report on the same snapshot. Record minutes, incorrect assignments and unresolved rows separately. A faster review that guesses at missing evidence fails the test. No time savings are assumed.

Offer a treasury reviewer the [Comet desk exercise](COMET-REVIEW.md) before asking them to install anything. The same destination-level receipts can support different claimant-level histories. Ask whether the team would use the original payment manifest, proportional attribution or manual review. If their policy always treats a merged destination as a single position, this workflow may add little value. Record that finding too.

## Evidence required for the next decision

1. Ask an independent lead to bring a public or synthetic case and choose their current comparison process.
2. Run the [two-person exercise](PILOT.md). Record mistakes found, time spent, required interventions and reasons to decline.
3. Ask the budget owner whether they would repeat it with a second case and who would approve it. Record a refusal as carefully as an acceptance.
4. Publish only consented, anonymized results. A successful rehearsal demonstrates usability. A production decision also needs independent contract review, operational ownership, legal approval and a plan for long-term data availability.

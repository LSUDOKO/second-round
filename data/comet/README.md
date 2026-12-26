# The Comet table

On 25 August 2026 an attacker drained the BLND/USDC pool that Blend uses on Stellar. On 23 October the
team paid people back in part, from the funds it had by then. This folder works out what a second round
would look like. It is a calculation on public data. No money has moved, and we have no connection to
the teams involved.

| File | What it is |
|---|---|
| `entitlements.csv` | Who is owed what. An unchanged copy of [the published table](https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/out/entitlements-64112319.csv), MIT licence in `LICENSE`. |
| `payments.json` | What was really paid, read from Horizon on 23 December 2026 (UTC). |
| `debts.csv` | The two joined: owed and already paid, for each person. |
| `table.json` | The table a second round would publish. |

`bun run import-comet` rebuilds the last two files. Add `--live` to read the payments from the ledger again.
People claim balances over time, so a live run can change `payments.json`. The table changes only if a
balance is taken back.

## What the ledger shows

| | BLND | USDC |
|---|---|---|
| Payments on 23 October | 506 | 441 |
| Sent directly | 412 | 422 |
| Sent as claimable balances | 94 | 19 |
| Of those, not claimed after two months | 89 | 17 |
| People still owed | 570 | 488 |
| Amount still owed | 35,989,916.21 | 474,755.63 |

- The payer can take back an unclaimed balance 182 days after it was made. It still counts as paid, unless the table is
  built after that. `bun run taken-back` calculates that case: 455,670.01 BLND and 5,353.28 USDC of catch-up. It has not happened.
- 63 BLND rows and 46 USDC rows got nothing. Each was due less than 0.01, so the catch-up here is tiny.
- Two payout addresses serve two people each. The ledger shows one sum for both, so we split it by what
  each is owed.

# Security

This is unaudited hackathon software for testnet. Do not use it with real money.

To report a problem privately, use **Report a vulnerability** on this repository's Security tab.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| The lead, before the lock | Replace the table, or cancel | Take deposits, because they are refused until the lock. Tokens sent straight to the address before then are not protected: after a cancel they go to the return address, not to the sender |
| The lead, after the lock | Nothing more than anyone else | Pause, upgrade, withdraw, or change a row |
| Anyone | Deposit, deliver, top up the budget, count tokens sent directly | Choose who is paid, or how much |
| A payee | Claim their own rows with one signature | Claim for another address |
| The asset's issuer | Freeze the contract's or a payee's balance, or claw it back if the asset allows it | Change the table |

## What could go wrong

| Risk | What stops it | Tested by |
|---|---|---|
| A made-up or changed row is paid | Every row needs a proof against the locked root. Proofs also carry the totals | `tests/table.rs` |
| A row is paid twice | What was paid is stored for each row, and only the difference is sent | `tests/claim.rs`, `tests/sequence.rs` |
| More is paid out than came in | Shares round down, and they are shares of counted money | `tests/rule.rs`, `tests/sequence.rs` |
| One person who cannot receive blocks everyone | A refused transfer skips that row | `tests/lifecycle.rs` |
| Someone drains the XLM budget with new addresses | A claim that pays nothing fails, and each address is helped once | `tests/claim.rs` |
| Someone else delivers first to spoil a claim | A claim passes over rows with nothing due | `tests/claim.rs` |
| Someone acts for the lead, a payee or a donor without their signature | Each call that needs a signature asks for it | `tests/auth.rs` |
| Someone publishes a table in a known team's name | The lead must sign the creation | `tests/lifecycle.rs` |
| A hidden row soaks up deposits | A row or sum with more catch-up than debt is refused | `tests/table.rs` |
| A token pretends to be a Stellar asset | The contract checks what kind of contract it is | `tests/lifecycle.rs` |
| A link sends a person to a fake contract, whose claim would ask the wallet to send away their own tokens | The claim page and `bun run repay claim` compare the deployed code and the table with the expected ones before asking for a signature | `e2e/claim.spec.ts` |
| Our service swaps a table, or a call that a payee signed | The page checks the table against the contract, and the signature covers the whole claim | `tests/unit/fees.test.ts`, `e2e/claim.spec.ts` |
| Someone uses our service to pay for other calls | It pays only for a claim or a delivery that pays someone, on a contract that runs our code. It never signs for its own account inside a call | `tests/unit/fees.test.ts` |

Tests of the contract are in `contracts/second-round/src/`. `bun run mutants` breaks a copy of the
contract in 16 ways, such as removing a check, and fails unless a test notices each one.

## What nothing here stops

- **A dishonest or mistaken table.** The contract proves that a row is in the table, not that the table is
  right. `bun run check-table` compares it with its source before the lock.
- **A lost table file.** Without it nobody can make a proof. Keep copies.
- **A stolen key.** Whoever holds a payee's key gets the payout.
- **An issuer that freezes or claws back.** After a clawback, rows delivered first are paid in full and later ones
  wait. See the [runbook](docs/RUNBOOK.md#2-check-the-asset) for how to prevent it.
- **A share that can never be received.** It stays in the contract, because nobody has the power to take it.

## Data we collect

None by default. If you set a Sentry DSN, bugs are reported after keys, addresses, signatures and hashes are
removed. `tests/unit/monitoring.test.ts` checks the bytes that are sent. The site
downloads Sentry only when a bug happens. No city, address or visit is recorded.
The service limits how often one network address can ask, and keeps no log of visits. It stores published tables, which
are public already, and the key of the testnet account that pays fees.


# Security

This is unaudited hackathon software for testnet. Do not use it with real money.

To report a problem privately, use **Report a vulnerability** on this repository's Security tab.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| The lead, before the lock | Replace the table, or cancel | Touch money, because none can enter yet |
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
| A token pretends to be a Stellar asset | The contract checks what kind of contract it is | `tests/lifecycle.rs` |

Test files are in `contracts/second-round/src/`. We also broke the contract in 14 ways on purpose, such as
removing a check, and at least one test failed each time.

## What nothing here stops

- **A dishonest or mistaken table.** The contract proves that a row is in the table, not that the table is
  right. `bun run check-table` compares it with its source before the lock.
- **A lost table file.** Without it nobody can make a proof. Keep copies.
- **A stolen key.** Whoever holds a payee's key gets the payout.
- **An issuer that freezes or claws back.**
- **A share that can never be received.** It stays in the contract, because nobody has the power to take it.

## Data we collect

None by default. If you set a Sentry DSN, bugs are reported after keys, addresses, signatures and hashes are
removed. `tests/unit/monitoring.test.ts` checks the bytes that are sent.

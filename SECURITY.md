# Security

This is unaudited hackathon software for testnet. Do not use it with real money.

## Report a problem

Please do not open a public issue for a security problem. Use
[Report a vulnerability](https://github.com/LSUDOKO/second-round/security/advisories/new) instead. Only the maintainer
can read it.

Tell us what an attacker could do, the steps or a transaction that shows it, and the commit or contract address. The
contracts, the command line, the site and the service in `worker/` are all in scope. Please test with your own
repayment on testnet, which `bun run demo` makes in two minutes. Only the newest commit on `main` is supported, and
there is no paid bounty.

We tried to break it ourselves, and [docs/REVIEW.md](docs/REVIEW.md) says what we found. No independent firm has audited it.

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
| A command signs for a contract that hides a transfer inside the call | Every command that opens a repayment compares its code with ours first | `src/cli/repay.ts`, `tests/unit/repayment.test.ts` |
| A table or an objection from a stranger prints something false in a terminal | Hidden characters in a table are refused, and are removed from objections and errors | `tests/unit/check.test.ts` |
| Our service swaps a table, or a call that a payee signed | The page checks the table against the contract, and the signature covers the whole claim | `tests/unit/fees.test.ts`, `e2e/claim.spec.ts` |
| Someone uses our service to pay for other calls | It pays only for a signed claim, a count or a delivery on a contract that runs our code, for an objection in our objections contract, and for a mint by Circle that names such a repayment. It never signs for its own account inside a call | `tests/unit/fees.test.ts` |
| Someone objects, or withdraws an objection, in another person's name | The person must sign both. Only the lead can answer | `contracts/objections/src/tests.rs` |
| A fault in the objections contract harms a repayment | It holds no money, and the repayment contract never calls it | `contracts/objections/src/lib.rs` |
| USDC is burned on another chain for a repayment that cannot use it | The page checks the contract, its asset and its room before it asks the wallet for anything. A burn cannot be undone | `e2e/return.spec.ts`, `tests/unit/bridge.test.ts` |
| Someone else finishes a return from another chain | They can, and it is harmless. Circle's signed message fixes the amount and the repayment | `tests/unit/bridge.test.ts` |
| Someone sends a person a link to a copy of this site | The claim page refuses a pasted link to any other site and says not to sign there. It cannot help someone who opens the copy itself, so the site and the bot never ask for a secret key and say so | `tests/unit/link.test.ts` |
| The passkey account has a fault | It can only object and withdraw its own objection, and the objections contract holds no money. Nothing is ever paid to it by this site, and it is offered on testnet only. Its code is OpenZeppelin's and has had no outside review | `web/passkey.ts`, `e2e/object.spec.ts` |
| Someone writes to our bot's users, or signs them up | Telegram proves each message with a secret made from the bot's token. Of a table, only a token's code, the amount and the short address of its issuer are in a message. A chat gets at most three a day about repayments, and none asks for a key | `tests/unit/alerts.test.ts`, `tests/unit/worker.test.ts` |

Unless a row says otherwise, tests of the contract are in `contracts/second-round/src/`. `bun run mutants` breaks a copy of the
contract in 16 ways, such as removing a check, and fails unless a test notices each one.

## What nothing here stops

- **A dishonest or mistaken table.** The contract proves that a row is in the table, not that the table is
  right. `bun run check-table` compares it with its source before the lock.
- **A lost table file.** Without it nobody can make a proof. Keep copies.
- **A stolen key.** Whoever holds a payee's key gets the payout.
- **An issuer that freezes or claws back.** After a clawback, rows delivered first are paid in full and later ones
  wait. See the [runbook](docs/RUNBOOK.md#2-check-the-asset) for how to prevent it.
- **Crowding out our service.** It looks after the 20 newest shared repayments, so someone who shares many can push others
  out. No money is lost: anyone can share a table again, run `bun run repay watch`, or press the button on the site.
- **Circle.** A return from another chain waits for Circle's signature. If Circle does not sign, the money does not arrive.
- **A share that can never be received.** It stays in the contract, because nobody has the power to take it.

## Data we collect

Our live site reports unexpected bugs to Sentry, after keys, addresses, signatures and hashes are removed.
`tests/unit/monitoring.test.ts` checks the bytes that are sent. The site downloads Sentry only when a bug happens. No
city, address or visit is recorded. A copy that you run yourself reports nothing, unless you set your own Sentry DSN.

The service limits how often one network address can ask, and keeps no log of visits. It stores published tables, which
are public already, and the key of the testnet account that pays fees. It lists the addresses of the repayments that
were shared with it at `/api/repayments`. Each of them is on the public ledger already. Anyone can ask `/api/addresses/` what
those repayments hold for any address. The answer comes from the ledger and the published tables, and we do not record who asked.

Someone who asks our Telegram bot for alerts gives us the number of their chat and the addresses they send. We store both, with
what the bot told them last, until they send `/stop`, or until a message fails because they blocked the bot. So we can connect a chat with an address, and Telegram
can too. Nothing else that they write is kept.


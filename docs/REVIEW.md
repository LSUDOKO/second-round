# Our own security review

On 24 and 25 December 2026 we tried to break this project ourselves. Three AI reviewers did most of the work, each
without seeing the others: one on the contracts, one on the service, the site and the commands, and one as a sceptical
judge. We checked each finding in the code before changing anything. This is not an independent audit, and nobody should
treat it as one.

**The repayment contract:** no way was found to steal, overpay or lock money, and it did not change. The serious problems
were around it, and all of those are fixed.

## Found and fixed

| Severity | What could happen | Now |
|---|---|---|
| Critical, for the service | Our service pays network fees. An objection sent without a signature made it sign with its own key, and a hostile contract could then take its test XLM. One reviewer proved it with a copy of the service. No repayment and no user was at risk | A call that needs a signature must bring one, the contract behind it must run our code, and a trial run that asks for the service's own authority stops the call. `tests/unit/fees.test.ts` |
| High | `repay cancel` and similar commands signed for a contract without checking its code. A hostile one could take the caller's tokens | Every command that opens a repayment compares its code first. `src/cli/repay.ts` |
| Medium | The service gave up on a repayment for good after some network errors, and sharing a table again and again kept the others waiting | It tries again, and every repayment waits its turn. `tests/unit/patrol.test.ts` |
| Medium | A network that did not answer looked like a contract with other code: "Do not sign anything for it" | Only an answer from the network counts. `tests/unit/repayment.test.ts` |
| Medium | Two objections in the same moment could collide, and one failed | The service tries up to three times, and the browser up to six when it sends the call itself. `tests/unit/fees.test.ts`, `tests/unit/shared.test.ts` |
| Low | Hidden characters in a table could fake text in a terminal. Addresses of other chains reached our bug reports. One IPv6 customer could count as many visitors | Refused, removed, and counted as one |
| Low | Known holes in `axios` and `semver`, which two libraries bring along. We found no way to reach them here | Patched versions. `bun audit` finds none |
| Low | Stellar Wallets Kit, added later, brings code for hardware wallets and other chains with 7 known holes. We load none of it | An empty package stands in for those parts. `bun audit` finds none |

## Found later, by an outside review

On 26 December 2026 an outside review confirmed four problems. None was in the repayment contract.

| What was wrong | Now |
|---|---|
| The documents could suggest that the catch-up rule matters in the Comet incident. It moves almost nothing there | They say so, and `bun run taken-back` calculates when it would matter |
| A new repayment could push one that was just visited out of our service's list, not the one shared first | The one shared first goes. `tests/unit/patrol.test.ts` |
| `bun run verify` did not check who got the USDC that came from Arc | It checks the 6, 3 and 1 USDC against the separate calculator. `src/cli/verify.ts` |
| When one address serves several people, rounding could lose the smallest unit of a payment | The parts add up to the payment. `tests/unit/settle.test.ts` |

## Found before the start page and the alerts were merged

On 26 December 2026 an AI reviewer who had not seen the work read the new wallet, start page and alerts. It found no way to steal
money, forge a message to the bot or read its token. We checked its 12 findings in the code and fixed them. The main ones:

| What could happen | Now |
|---|---|
| The network took a transaction but its answer was lost, and the page called it a failure. A second press could deposit twice, or make a second repayment | A repeated answer counts as taken. If the end is unknown, the message says so and links to the transaction. `tests/unit/network.test.ts` |
| After practising, a real table kept the notice period of 30 seconds | Each new file starts at 3 days. `e2e/start.spec.ts` |
| The last reminder about the Comet payout came about 5 hours before the payer could take it back, not a day | The timer looks once an hour. `tests/unit/alerts.test.ts` |
| Someone who was paid and then got stuck again with less was not told | A payment that arrived is forgotten, so the next one is new. `tests/unit/alerts.test.ts` |
| A token could call itself XLM in a message, and a slow Telegram could hold up payments for minutes | Its code and issuer are named as such, and a visit stops at the first silence. `tests/unit/alerts.test.ts` |
| A lead who chose the wrong wallet had to reload the page | They can choose again, and a throwaway key is kept while the page is open. `e2e/start.spec.ts` |

## Known, and not fixed

- Someone who shares 20 repayments can push others out of our service's list. See [SECURITY.md](../SECURITY.md#what-nothing-here-stops).
- Someone who objects from many new accounts all the time can get in the way of others. An answer to an objection does not
  prove which text it answers. Both are in [DESIGN.md](DESIGN.md#objections), and a full fix needs a new objections contract.
- A stranger can use up the three alerts a chat gets in a day, so a real one comes later. See [DESIGN.md](DESIGN.md#alerts).
- `cargo audit` lists two holes in packages that only the contract's test tools use. They are not in the deployed code.

## Tried against the contract, without success

The attacks are in `contracts/second-round/src/tests/attacks.rs`, and `cargo test --locked` runs them.

- 300 random tables whose debts add up to the largest amount a balance can hold
- False sums inside the table's tree, the same row under other numbers, and one row many times in a batch
- A hostile token that calls back into the contract, or tries to use its authority
- Tokens that the issuer freezes, takes back and refills
- XLM as the repaid asset while XLM also fills the budget, in 59 runs of 30 random calls
- A claim of two assets that fails half way
- Paid records that are older than the network keeps them
- The exact second of the lock, the last cancel and the end of the budget

## Not covered

- Scout, the scanner that Stellar's documentation lists. Its installer failed on our machine.
- A payee that is a smart contract and calls back while it approves a payment.
- The network's own limits for the largest batch. We measured it in the test tools, and repaid 570 accounts on testnet.

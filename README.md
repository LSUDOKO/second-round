<p align="center">
  <img src="web/public/icon.svg" alt="Second Round logo: two halves of a ring, one silver and one gold" width="112">
</p>

<h1 align="center">Second Round</h1>

<p align="center">
  <b>Repay the people hurt by an exploit on Stellar, as the stolen money comes back in pieces.</b><br>
  One published table. Every later payment counts what each person already got.
</p>

<p align="center">
  <a href="https://github.com/LSUDOKO/second-round/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/LSUDOKO/second-round/ci.yml?branch=main&style=for-the-badge&label=CI&labelColor=000000&color=c48a1c"></a>
  <a href="https://github.com/LSUDOKO/second-round/actions/workflows/testnet.yml"><img alt="Testnet run" src="https://img.shields.io/github/actions/workflow/status/LSUDOKO/second-round/testnet.yml?branch=main&style=for-the-badge&label=Testnet%20run&labelColor=000000&color=c48a1c"></a>
  <a href="https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4"><img alt="Soroban contract on Stellar testnet" src="https://img.shields.io/badge/Soroban-Protocol%2030%20testnet-ffc24a?style=for-the-badge&labelColor=000000"></a>
  <a href="#what-the-tests-cover"><img alt="61 contract tests" src="https://img.shields.io/badge/contract%20tests-61-c9ced5?style=for-the-badge&labelColor=000000"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-c9ced5?style=for-the-badge&labelColor=000000"></a>
</p>

<p align="center">
  <a href="https://second-round.adoranto737.workers.dev"><b>Website</b></a> ·
  <a href="https://second-round.adoranto737.workers.dev/try/"><b>Run a repayment in your browser</b></a> ·
  <a href="docs/pitch-deck.pdf"><b>Pitch deck</b></a> ·
  <a href="docs/whitepaper.pdf"><b>White paper</b></a> ·
  <a href="#for-judges">For judges</a> ·
  <a href="#contracts-and-transactions">Contracts</a> ·
  <a href="docs/RUNBOOK.md">Run your own</a>
</p>

<p align="center">
  <img src="docs/brand/banner.jpg" alt="Second Round: stolen money comes back in pieces. A broken glass coin, partly put back together with gold" width="100%">
</p>

Built by **Arpit Singh** for Stellar Hacks: Full Orbit.

**Testnet prototype.** [Run the demo](#how-to-run) · [Check the evidence](#for-judges) · [Assess market fit](docs/MARKET.md) · [Rehearse with your own records](docs/PILOT.md)

## In one minute

**The problem.** In August 2026 an attacker drained a pool that Blend uses on Stellar. In October the victims were paid
back in part. **The [December snapshot](data/comet/README.md) shows 570 outstanding BLND claims and 488 USDC claims.** If more money comes back,
the team has to work out every share again, count the first payment, and reach the people who could not receive it.

**What Second Round does.** The recovery lead publishes one table: who is owed what, and what they already got. It locks
for good. After that, anyone can send recovered money to a Soroban contract, and anyone can deliver it. People who were
skipped are brought level first. With a funded reserve budget and an eligible asset, even someone without a Stellar account can collect with one signature.

**Try the arithmetic.** Three people lost 100 each. Two got 40 back. The third got nothing.
When 55 comes back, the third gets 40 first. The remaining 15 splits equally.
The payments are **5, 5 and 45**. All three have now received 45.
[Repeat the example](docs/PILOT.md#a-small-exercise-with-a-known-answer) and see how the next two deposits settle.

| Claim | Measured result | Check it |
|---|---|---|
| It works from start to finish | Four people repaid over two recoveries on testnet, in about two minutes, with no key | `bun run demo` |
| It handles a real incident's size | 570 accounts repaid in 2 rounds of 10 transactions. 35,989,916.2146896 MOCK came in and the same amount went out | `bun run verify` |
| No account is needed to be paid | One signature opened an account and a trustline, and paid 40 MOCK | [Transaction](https://stellar.expert/explorer/testnet/tx/d4b853fe714d65a67603d3e0b6bd27322253e9e52713c68853402a88bd768e2a) |
| Money can return from another chain | 10 test USDC burned on Arc Testnet, minted into a repayment, paid to three people | [Burn](https://explorer.testnet.arc.io/tx/0xb5910dd9f6ac973074cb730535c0722f4e9ede47ab134d8a4c98fa7a7e914faa), [mint](https://stellar.expert/explorer/testnet/tx/90672e40a18ce74a6623bf0934238fd625d0decbd1c0e0c38f74be55e4e620ff) |
| The problem is real | 106 of 113 October claimable balances were still waiting in the [December snapshot](data/comet/README.md) | [Live from the main network](https://second-round.adoranto737.workers.dev/unclaimed/) |
| The tests notice mistakes | We broke the contract in 16 ways. The tests caught 16 | `bun run mutants` |

### Can an unchanged claim receive a different payout?

**Yes.** In the [replacement exercise](docs/REPLACEMENT.md), two edits change three payouts. With the same 75 MOCK deposit, the claimant whose row stayed the same would receive **59.090909 instead of 51.6666666**. A small deposit of 37.5 would hide the difference. Run `bun run impact --summary` to compare three deposit sizes offline.

## Important links

| What | Link |
|---|---|
| Live site | [second-round.adoranto737.workers.dev](https://second-round.adoranto737.workers.dev) |
| Film with voice, 3 and a half minutes | [youtu.be/TZRmENcSXTE](https://youtu.be/TZRmENcSXTE) |
| Short video, 80 seconds | [docs/media/demo.mp4](docs/media/demo.mp4) |
| Try a repayment, no wallet needed | [/try](https://second-round.adoranto737.workers.dev/try/) |
| Pitch deck, 15 slides | [docs/pitch-deck.pdf](docs/pitch-deck.pdf) |
| White paper, 10 pages | [docs/whitepaper.pdf](docs/whitepaper.pdf) |
| Main contract on testnet | [CBJERH52...YW3WQ4](https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4) |
| Design and known limits | [docs/DESIGN.md](docs/DESIGN.md) |
| Our own security review | [docs/REVIEW.md](docs/REVIEW.md) |
| Steps for a recovery team | [docs/RUNBOOK.md](docs/RUNBOOK.md) |
| The real incident's data, with sources | [data/comet](data/comet/README.md) |

<table>
<tr>
<td width="58%"><a href="docs/pitch-deck.pdf"><img src="docs/media/deck-cover.jpg" alt="First slide of the pitch deck"></a></td>
<td width="42%"><a href="docs/whitepaper.pdf"><img src="docs/media/paper-cover.jpg" alt="First page of the white paper"></a></td>
</tr>
</table>

## How to run

```bash
git clone https://github.com/LSUDOKO/second-round && cd second-round
bun install && bun run demo
```

You need [Bun](https://bun.sh) 1.4 and nothing else: no key, no account, no Rust. In about two minutes it
repays four people on testnet over two recoveries, and prints a link for every transaction.

| Next | Command | Needs |
|---|---|---|
| Compare two versions at equal funding | `bun run impact` or `bun run impact --summary` | Bun after install, [worked example](docs/REPLACEMENT.md) |
| Model three deposits against both Comet assets offline | `bun run pilot` | Bun after install, [expected JSON](docs/comet-rehearsal.json) |
| Compare the saved runs on testnet with this code | `bun run verify` | Bun |
| Bring test USDC back from Arc Testnet | `bun run cross-chain` | Bun |
| Read the real incident from the ledger again | `bun run import-comet --live` | Bun |
| Calculate what the rule would do if uncollected balances were taken back | `bun run taken-back` | Bun |
| Run the site at http://localhost:4180 | `bun run build && bun run preview` | Bun |
| Run every check that needs no network | `bun run check` | Rust, which `rustup` installs at the pinned version |

## See it work

[![The end of a repayment in the video: all four people have 70 of 100](docs/media/demo.jpg)](docs/media/demo.mp4)

**[Watch the film](https://youtu.be/TZRmENcSXTE)** (3 and a half minutes, with voice and captions). It explains the problem and the rule, then walks
through the site step by step on testnet.

[The short video](docs/media/demo.mp4) shows the live site for 80 seconds, with captions and no sound. Waiting is shortened where the
caption says so. The repayment in it is [this contract](https://stellar.expert/explorer/testnet/contract/CCSRV6INGETHYQTYSDOETY5SCWHFIHCFZ7U6CRVI453BL4DI6HP4CLEG).

![The landing page: a glass coin breaks, then comes back in three parts while four people are repaid](docs/media/story.gif)

The coin breaks into the amounts of the testnet run. 80 comes back and only Ana and Ben get it. The next
80 goes to Cam and Dee, who were skipped. Then 120 is shared. The last 120 is still missing, so the coin stays
open. A test compares its pieces with the published table.

![A whole repayment on testnet from the browser, ending with all four people at 70 of 100](docs/media/repayment.gif)

A real run on testnet from the [Try it](https://second-round.adoranto737.workers.dev/try/) page. It took 101 seconds and
plays here about 9 times faster. This is [the contract it made](https://stellar.expert/explorer/testnet/contract/CDGYF4F5DOJUBOLKXSGC4ADP4MC2GQWOYFRSPCMIHX6OKE5IHBZ6W475).

| Look up what an address is owed | See what the next deposit would pay |
|---|---|
| ![Picking Dee shows 70 of 100 paid and what stops the rest](docs/media/look-up.gif) | ![Typing 60 shows 15 more for each person](docs/media/next-deposit.gif) |
| **Bring in USDC that was burned on another chain** | **Audit a repayment to 570 people from the ledger** |
| ![Bringing in 10 test USDC from Arc, which says that this money already arrived](docs/media/return.gif) | ![The audit answers Yes to five checks, one of them that 570 people were paid in 20 transactions](docs/media/audit.gif) |
| **Build a table for an incident from its debts** | **Object to a table before it locks** |
| ![Building the Comet table from a list of debts and the ledger](docs/media/build.gif) | ![Reading the objections to a table and writing a new one](docs/media/object.gif) |

The last four were recorded on the live site. Waiting times are shortened. In the return, the USDC had already arrived, and
the page says so instead of bringing it in twice.

## The problem

**On 25 August 2026** an attacker took [717,518.92 USDC](https://eww.monster/blend-comet-exploit/) from the Comet BLND/USDC
pool that Blend uses on Stellar. White hats saved part of the pool. **On 23 October** the recovery team paid out what it had.
We read that payment from the public ledger and joined it with the published list of debts.

![BLND is 41.2 percent paid and 36.0 million is still owed to 570 people. USDC is 29.8 percent paid and 474,756 is still owed to 488 people](docs/media/problem.jpg)

| | BLND | USDC |
|---|---|---|
| Owed at first | 61,204,633.93 | 676,561.29 |
| Paid on 23 October 2026 | 25,214,717.71 (41.2%) | 201,805.65 (29.8%) |
| **Still owed** | **35,989,916.21** | **474,755.63** |
| People still owed | 570 | 488 |
| Payments that could not be delivered | 94 | 19 |
| Of those, still not collected on 25 December 2026 | 89 | 17 |

Those last payments are real money, and you can [see them on the site](https://second-round.adoranto737.workers.dev/unclaimed/), read live from the main network:

![The Unclaimed page reads 106 waiting payments for 96 addresses from the main network](docs/media/unclaimed.gif)

Three things go wrong here, and none of them is about finding the money:

1. **The work starts again.** Another payment needs a new list. Someone subtracts the first payment for each person and each
   asset, and everyone has to trust the new list as much as the first.
2. **People who cannot receive are hard to pay.** On Stellar an account must exist and must have opened a trustline before it
   can hold a token. 113 payments were left as claimable balances for this reason. The payer can take them back after 182 days.
   The next payment meets the same accounts again.
3. **An operator stays in the middle.** Whoever posts the lists decides who is paid, how much and when.

**What Second Round would change in Comet.** The rule that brings skipped people level first moves almost nothing there. The 113
payments count as already paid, because that money was set aside for those people. The whole catch-up in
[`table.json`](data/comet/table.json) is about 0.097 BLND in 64 of 570 rows and 0.078 USDC in 47 of 488 rows, as
`bun run import-comet` prints. What helps in Comet is the rest: the table remembers round one, new money is shared by
what is still owed, and people with no trustline can be paid.

A balance that the payer takes back still counts as paid, unless the table is built after that. After the lock it
cannot be corrected.

**Calculated, not something that happened:** suppose the payer takes back the 89 BLND and 17 USDC balances that nobody has collected,
and makes the table after that. Those people then got nothing in round one, and the catch-up is 455,670.01 BLND
and 5,353.28 USDC. `bun run taken-back` prints what an example deposit would give each group:

| Example deposit | Who | With the rule | Shared only by what is still owed |
|---|---|---|---|
| 1,000,000 BLND | 89 people whose balance was taken back | 465,506.82 | 30,348.39 |
| | 481 other people | 534,493.18 | 969,651.61 |
| 10,000 USDC | 17 people whose balance was taken back | 5,476.46 | 373.81 |
| | 471 other people | 4,523.54 | 9,626.19 |

**When money comes back, it is often only a part.** Of [272 large crypto thefts](https://czb.com/en/hacks/recovery.html) in one public database, money came
back in 57. In 31 of those 57, it was less than half. Recovery in steps has a history too: when the Nomad bridge reopened after its 2022 exploit, it gave users
[tokens for their share](https://tokenist.com/nomad-bridge-to-relaunch-and-provide-partial-refunds-via-nfts/) that also cover funds recovered later.

We have no connection to the teams in the Comet incident. No second payment has been confirmed there. It is our model
case because all of its numbers are public.

## How it works

1. **Publish.** The recovery lead publishes a table: who is owed what, and what they already got. Everyone can check it
   and object during a notice period.
2. **Lock.** The table locks for good, and the lead has no power left.
3. **Deposit.** Anyone can send recovered money to the contract. It refuses more than is owed.
4. **Deliver.** Our service delivers the money of the 20 repayments that were shared last, and anyone can do the same for any
   repayment. People who can receive are paid without doing anything.
5. **Claim.** Someone with no trustline, or no account, signs once. The contract opens what is missing from a small
   XLM budget and pays them in the same transaction.

### The payout rule

![The same 200 shared in two ways: only by what is still owed gives 77.5, 77.5, 62.5 and 62.5. Second Round gives 70 to each](docs/media/rule.jpg)

Four people are owed 100 each. Round one gave Ana and Ben 40, and skipped Cam and Dee. Then 200 more comes back.
Sharing it only by what is still owed leaves Cam and Dee behind for good. Second Round brings them to 40 first, then shares the
rest, and everyone reaches 70.

```text
due = catch_up × min(N, C) / C  +  (unpaid − catch_up) × max(0, N − C) / (T − C)

N  new money so far      T  all unpaid debt      C  all catch-up
```

Both parts are rounded down. The result depends only on the total that came back, so ten small deposits and one large one end at the same amounts.
Payments never exceed deposits, nobody gets more than they are owed, and full funding pays everyone exactly. The
[white paper](docs/whitepaper.pdf) has the arguments, and [`rule.rs`](contracts/second-round/src/rule.rs) has the code.

![The rule moving: gold fills the empty columns first, then all four rise together](docs/media/payout-rule.webp)

## For judges

The [event rubric](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) gives the most weight to running code. After installation, these checks separate the evidence.

| Question | How to check | What to look for |
|---|---|---|
| Can I reproduce the numbers without a wallet? | `bun run pilot` | Two assets, 574 claimant addresses, 571 payout addresses and zero remaining debt at full funding. This is a projection. |
| Did payments actually run on Stellar? | `bun run verify` | Deployed code, table hashes and ledger transfers agree for the saved testnet runs. [Inspect the receipts](#contracts-and-transactions). |
| What happens with a bad list? | `bun run build && bun run preview`, then [check an example with mistakes](http://localhost:4180/check/) | Four problems, including a missing claimant and a changed destination. A failed comparison cannot produce a rehearsal report. |
| Could a correction affect someone whose debt stayed the same? | `bun run impact`, then [verify a reviewer’s report](docs/REPLACEMENT.md) | At 75 MOCK, three payouts change although only two records changed. A different issuer or stale summary prevents a matching review. |
| What happens when evidence is missing? | [Check the saved decision](docs/RECONCILE.md) or run `bun run reconcile --summary` | The initial scan flags four operations. Applying one documented decision leaves three pending. CSV export stays blocked in both cases. |
| Can the totals balance while individual credits differ? | `bun run review:comet` · [Inspect one receipt](docs/COMET-REVIEW.md) | Six credits differ across two possible interpretations. Check the original payout records before locking. |
| What could still go wrong? | [Design limits](docs/DESIGN.md#known-limits) and [security status](SECURITY.md) | A correct calculation cannot establish eligibility, compel an issuer to accept a transfer or undo a locked mistake. |


### Working product, 30 points

> Does it build, run and do what your README says?

| What it does | Proof | Repeat it |
|---|---|---|
| Builds and runs from a clean copy | [CI](https://github.com/LSUDOKO/second-round/actions/workflows/ci.yml) builds and tests every change | `bun install && bun run demo` |
| Runs a whole repayment on testnet | [The demo contract](https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4) and its nine linked transactions | Press **Start the repayment** on [Try it](https://second-round.adoranto737.workers.dev/try/) |
| Pays someone with no Stellar account, with one signature | [`d4b853fe71...`](https://stellar.expert/explorer/testnet/tx/d4b853fe714d65a67603d3e0b6bd27322253e9e52713c68853402a88bd768e2a) | The demo prints a new one |
| Pays 570 people | [The contract](https://stellar.expert/explorer/testnet/contract/CCDS6Z5EIVOWOPPMYWG6GYXEBSTOQSSB64LUXXOLTQAPTVJHD6GMQBZA), 20 delivery transactions, 0 left waiting | `bun run verify`, or a new one with `bun run rehearse` |
| Brings USDC back from another chain | [Burn on Arc](https://explorer.testnet.arc.io/tx/0xb5910dd9f6ac973074cb730535c0722f4e9ede47ab134d8a4c98fa7a7e914faa), [mint on Stellar](https://stellar.expert/explorer/testnet/tx/90672e40a18ce74a6623bf0934238fd625d0decbd1c0e0c38f74be55e4e620ff) | `bun run cross-chain` |
| Runs the code that is in this repository | `verify` compares the wasm, the table and the ledger | `bun run verify`: PASS on every line |

### Innovation, 25 points

> Is this new for Stellar, or a real twist on a known idea?

Paying in rounds is a known idea, and so are Merkle payouts. These are the twists:

- **The debts are fixed once, and the rule remembers.** Each deposit first brings up the people an earlier round skipped, even
  when that round was paid before this contract existed. Nobody posts a new list. [`rule.rs`](contracts/second-round/src/rule.rs)
- **The table proves its own totals.** A sum tree carries the debts up to the root, so a dishonest author cannot promise more than the
  published total. [`table.rs`](contracts/second-round/src/table.rs)
- **One signature from nothing to paid.** In one transaction the contract creates the account, opens the trustline and pays.
- **Everyone sees whose share a deposit raised.** Each source of money gets its own address of the same contract, which Protocol 30 made
  possible. [`returns.ts`](src/lib/returns.ts)
- **Money burned on another chain is minted into the repayment itself**, not into a team's wallet.

We looked for other Stellar contracts that do this and found none. The closest is Merkl, and [we say when it is the better choice](#why-not-something-else).

### Market fit, 25 points

> Who is it for, and would they actually use it?

**The first user is the person responsible for a second distribution.** A protocol has paid what it recovered so far. An exchange offers to return more. Before accepting it, the treasury needs to know who is still owed money, which balances remain claimable and who can review a mistake.

The [Comet exercise](docs/comet-rehearsal.json) gives that lead 1,058 asset rows to reconcile. They cover **574 claimant addresses and 571 payout addresses**. Two assets can belong to the same claimant, and several claimants can share a destination. A spreadsheet keyed only by payout address loses this distinction.

**Start before any funds move.** A reviewer can use the [offline reconciliation check](docs/RECONCILE.md) with the treasury’s existing spreadsheet. In the public Comet example, **4 of 947 operations** went to shared destinations for the same asset. One documented decision changes two prior credits. The [saved report](docs/comet-credits.json) leaves three transfers open and the checker withholds its CSV export. Those four transfers are the attribution queue. The complete ledger still needs verification.

**Why switch?** A team that approves a fresh list for each of three recoveries would make three allocation decisions. With fixed debts it can review one table, then audit three sets of transfers. The lead still has to check eligibility, handle objections, preserve the file and monitor delivery. If entitlements are changing, a [revisable campaign](#a-second-round-done-two-ways) is safer.

**What can a team try today?** Compare an independently supplied CSV with a proposed table using `bun run pilot table.json debts.csv`. The report separates each asset, shows the number of destinations, and tracks rounding through 25%, 50% and full funding. An independent reviewer can repeat the calculation without a signing key. [Run the exercise](docs/PILOT.md) or [review the adoption and cost assumptions](docs/MARKET.md).

| Evidence of the need | Source |
|---|---|
| 574 claimant addresses have an outstanding balance, including 570 with BLND | [Source and ledger methodology](data/comet/README.md) and `bun run pilot` |
| 106 of 113 undelivered payments were still waiting after two months | [Live from the main network](https://second-round.adoranto737.workers.dev/unclaimed/) |
| 133 of the 1,058 payments still owed would have been refused on 24 December 2026, because a trustline is missing. At most 66.5 XLM would open them all | `bun run safety data/comet/table.json` |
| Stellar's own standards ask teams for "a user restitution plan that the team can actually execute" | [Stellar Development Foundation, July 2026](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices) |

**Who received credit for the first payment?** One [23.7928999 USDC transfer](https://horizon.stellar.org/operations/279597818305413121) went to a destination shared by two claimants. Xycloo confirmed that the full transfer was credited to the claimant whose allocation matched it exactly. This confirmation covers only that payment.

A proportional split would have credited the second claimant 0.0000383 USDC instead of zero. Both methods balance to the same destination total, but they leave different amounts due to each claimant. That is why a reviewer needs claimant-level records before approving the next round.

Run `bun run review:comet` to see the [six credits that differ](docs/COMET-REVIEW.md) side by side, with the operation IDs needed to check each one. The [offline tests](tests/unit/comet-review.test.ts) compare 947 transfers. The report leaves settlement unchanged.

**Adoption is unproven.** No external recovery team has committed to using Second Round. The next test is whether a lead and reviewer can detect an omitted row, resolve it and agree on the same table without help from the author. The [pilot worksheet](docs/PILOT.md#record-the-outcome) records time, interventions and reasons to decline. The public [Comet calculator](https://second-round.adoranto737.workers.dev/repayment/?table=comet) models a possible next deposit. It does not represent an agreement to repay anyone.

### Code quality, 20 points

> Would another developer trust it and build on it?

- **The rule is written twice**, by code that shares nothing, and compared on every Comet row. [`src/reference`](src/reference)
- **The tests are tested.** 16 faults were put into a copy of the contract, one at a time. All 16 were caught. `bun run mutants`
- **We attacked it ourselves** and published what we found, including one critical fault in the fee service that is now fixed. [Our review](docs/REVIEW.md)
- **Small and pinned.** The contract is 911 lines of Rust without its tests. Tool and library versions are locked.
- **Made to be reused.** [`src/lib`](src/lib) is a plain TypeScript client, and [the command line](#use-it-for-your-own-repayment) covers every step.

## Contracts and transactions

Everything is on Stellar **testnet**. Each address opens in a public explorer.

| Contract | What it proves |
|---|---|
| [`CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4`](https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4) | The demo repayment: four people, two recoveries |
| [`CCDS6Z5EIVOWOPPMYWG6GYXEBSTOQSSB64LUXXOLTQAPTVJHD6GMQBZA`](https://stellar.expert/explorer/testnet/contract/CCDS6Z5EIVOWOPPMYWG6GYXEBSTOQSSB64LUXXOLTQAPTVJHD6GMQBZA) | A real incident's size: 570 accounts, two rounds |
| [`CA6SPHRVPYJV4R2QCNUGY4AOEGL5NDFCICNYQDGEPP5N6J7HL5BTQWON`](https://stellar.expert/explorer/testnet/contract/CA6SPHRVPYJV4R2QCNUGY4AOEGL5NDFCICNYQDGEPP5N6J7HL5BTQWON) | Paid with USDC that came from Arc Testnet |
| [`CALZXAKDTD5R46GMSHBC5DN64SG4VANAXRDQ5GY4PNY23KL7EACF24TK`](https://stellar.expert/explorer/testnet/contract/CALZXAKDTD5R46GMSHBC5DN64SG4VANAXRDQ5GY4PNY23KL7EACF24TK) | Objections to tables. It holds no money |
| [`CCMWSR3GS6G7SNXFCR4B42BKTVWHDMEFBRQRCN34EQ3FNFOCO3PKG4SM`](https://stellar.expert/explorer/testnet/contract/CCMWSR3GS6G7SNXFCR4B42BKTVWHDMEFBRQRCN34EQ3FNFOCO3PKG4SM) | An open repayment for the Return page |
| [`CBLAY5HVD4HVM6PUGQBYRH3ZDHCPF6EQRM2RW7NUO5P3P3QHV3P2QD24`](https://stellar.expert/explorer/testnet/contract/CBLAY5HVD4HVM6PUGQBYRH3ZDHCPF6EQRM2RW7NUO5P3P3QHV3P2QD24) | People who cannot be paid yet, for four different reasons |

| Transaction | What happened |
|---|---|
| [`e93287ca91...`](https://stellar.expert/explorer/testnet/tx/e93287ca9124deea330f73f0dbcc0e1527becaa81a6e3091d194cabf716b09ab) | The repayment was created |
| [`d2f0e3f592...`](https://stellar.expert/explorer/testnet/tx/d2f0e3f59244f9d1f7ddd79823027c5cb2ddf53b73ad55d521756e103a03ab25) | 80 MOCK came back |
| [`ae07df4a6f...`](https://stellar.expert/explorer/testnet/tx/ae07df4a6fff3e393fc429c0032fe0a57356ee4f5d03dc3739bf6257e4ee11ac) | Cam signed once and was paid |
| [`d4b853fe71...`](https://stellar.expert/explorer/testnet/tx/d4b853fe714d65a67603d3e0b6bd27322253e9e52713c68853402a88bd768e2a) | Dee had no account. One signature opened it and paid |
| [`563124012a...`](https://stellar.expert/explorer/testnet/tx/563124012a169208949d5019a6e259b5107088b8c4805d414114cc79b26a2976) | Four people paid in one transaction, with no signature from them |
| [`905d7ebe33...`](https://stellar.expert/explorer/testnet/tx/905d7ebe333331a9f1462a6243f3879aa1451b9aac13cbadfeebe0c28cbf528a) | The first of 20 deliveries to 570 accounts |
| [`90672e40a1...`](https://stellar.expert/explorer/testnet/tx/90672e40a18ce74a6623bf0934238fd625d0decbd1c0e0c38f74be55e4e620ff) | 10 test USDC minted straight into a repayment |
| [`b0a1a50896...`](https://stellar.expert/explorer/testnet/tx/b0a1a508961a4e8bb92bb0bb20acd718c6d0eea965ff7b5f628dcb58e0dd737b) | That USDC paid to three people |

All the others are in [`deployments`](deployments). SHA-256 of the deployed code, which `bun run verify` compares:

```text
second_round.wasm  0d641fc0982c878705a4d5b9c04c485bf0c5c1487adc9f4fa0dbad6824678f69
objections.wasm    d6d459bcb024568292eae71717fcf6e8c4acde09d88d1e2e3adc724012665ea2
```

## Results

| Measured on testnet | Result |
|---|---|
| Accounts repaid in one repayment | 570. Round one paid 569, because one share rounds to zero |
| Delivery transactions | 10 for each round |
| Money in and out | 35,989,916.2146896 MOCK in, the same amount out |
| Rows that fit in one transaction | 66 were paid and 67 failed. We send 60 |
| Fee for each person | About 0.052 XLM the first time, 0.0006 XLM in later rounds |
| Help for someone with no account | 1.5 XLM from the budget, for the account and one trustline |
| Whole run in the browser | 101 seconds |

### Why the rehearsal and current table differ

The [December 23 testnet rehearsal](deployments/comet-size.json) used the earlier allocation and paid out **35,989,916.2146896 MOCK**.
On December 26 a [rounding correction](https://github.com/LSUDOKO/second-round/commit/e225773) preserved the last two smallest units of prior payments when splitting shared destinations.
The [current source calculation](docs/comet-rehearsal.json) therefore shows **35,989,916.2146894 BLND** still owed.
The 0.0000002 difference comes from the input versions. The recorded rehearsal fully reconciles against its [original table](deployments/comet-size-table.json).
Use `bun run verify` for that historical run and `bun run pilot` for the current calculation.

### What the tests cover

| Kind | Count | What they cover |
|---|---|---|
| Contract tests | 61 | Rules, life cycle, claims, proofs. 14 are attacks, and one makes random calls in random order |
| Client and service tests | 134, run `bun run test` | Tables, fees, delivery, error messages, the separate calculator |
| Browser tests | 68, and 20 more on testnet | The site, keyboard use, accessibility. CI runs the 68 in Chrome, and all but one again in WebKit as an iPhone |
| Broken on purpose | 16 of 16 caught | Faults put into a copy of the contract |

### Check our claims

<details>
<summary>16 claims, each with a command or a page, and what to expect</summary>

| Claim | How to check it | Expect |
|---|---|---|
| It works from start to finish | `bun run demo` | A new contract and 9 linked transactions |
| The deployed code is this code, and the ledger shows who was paid what | `bun run verify` | PASS on every line, for two saved runs and one return from another chain |
| It handles a real incident's size | The second run in `bun run verify`, or a new one with `bun run rehearse` | 570 throwaway accounts repaid in two rounds of 10 transactions. In round one 569 are paid, because one share rounds to zero |
| The Comet numbers come from the ledger | `bun run import-comet --live` | 506 BLND and 441 USDC payments |
| Real money from the Comet payout is still waiting | Open [Unclaimed](https://second-round.adoranto737.workers.dev/unclaimed/). It reads the main network when it opens | On 24 December 2026: 106 payments for 96 addresses, 455,669.91 BLND and 5,353.20 USDC |
| Payments that would be refused are found first | `bun run safety data/comet/table.json` reads all 570 real people's accounts in about two seconds | On 24 December 2026: 925 of 1,058 payments would arrive, and at most 66.5 XLM opens the 133 missing trustlines |
| It says who could not be paid, and why | `bun run repay status CBLAY5HVD4HVM6PUGQBYRH3ZDHCPF6EQRM2RW7NUO5P3P3QHV3P2QD24 deployments/unfinished-table.json`, or [the same on the site](https://second-round.adoranto737.workers.dev/repayment/?contract=CBLAY5HVD4HVM6PUGQBYRH3ZDHCPF6EQRM2RW7NUO5P3P3QHV3P2QD24) | People with no account, no trustline, a frozen one and a full one, made by `scripts/unfinished.ts` |
| Anyone can audit a repayment without trusting the contract or us | `bun run repay audit CCDS6Z5EIVOWOPPMYWG6GYXEBSTOQSSB64LUXXOLTQAPTVJHD6GMQBZA deployments/comet-size-table.json` | Five PASS lines. The ledger's own transfers match the contract's records, and a separate calculator agrees on every share |
| Money sent back is marked with its source, and anyone can see whose share it raised | Open [Return](https://second-round.adoranto737.workers.dev/return/), name a sender, and press "Send 100 test XLM to it". Or run `bun run repay receipt CCMWSR3GS6G7SNXFCR4B42BKTVWHDMEFBRQRCN34EQ3FNFOCO3PKG4SM deployments/open-table.json 93ab585c6b0bd749789b536f4d6a8408f58070c5cbe3cf8dd672297d6ec59094` | The sender's number, and five people who get 50, 30, 15, 4 and 1 XLM of it. The network keeps these details for a week, so the saved transaction stops showing the people after that |
| USDC on another chain can come back straight into a repayment | `bun run cross-chain` needs no keys and takes about two minutes. It buys test USDC, moves it to Arc Testnet as a finder's money, burns it there, and mints it into a new repayment through Circle's CCTP. Or open [Return](https://second-round.adoranto737.workers.dev/return/), press "Use one we sent", then "Bring it in" | A chain of linked transactions on both networks, and three people paid 6, 3 and 1 USDC. Saved run: [burn on Arc](https://explorer.testnet.arc.io/tx/0xb5910dd9f6ac973074cb730535c0722f4e9ede47ab134d8a4c98fa7a7e914faa), [mint on Stellar](https://stellar.expert/explorer/testnet/tx/90672e40a18ce74a6623bf0934238fd625d0decbd1c0e0c38f74be55e4e620ff) |
| It works for any incident, not only Comet | Open [Build a table](https://second-round.adoranto737.workers.dev/check/?do=build), press "Fill in the Comet incident", then "Build the table" | It gets only the list of debts, the paying account and a day. It reads the payments from the main network and arrives at the same 1,058 rows as our Comet table |
| Someone who was left out can say so before the table locks, and the lead cannot delete it | Open [Object to a table](https://second-round.adoranto737.workers.dev/check/?do=object), read the objections, write one, and press "Object with a test account" | Your text appears with its address, marked "Not in the table", and links to its transaction. The second contract is [CALZXAKD...4TK](https://stellar.expert/explorer/testnet/contract/CALZXAKDTD5R46GMSHBC5DN64SG4VANAXRDQ5GY4PNY23KL7EACF24TK) |
| Someone with no wallet and no XLM can object, with a passkey | On the same page press "Object with a passkey". Or run `bun run build && PW_CHANNEL=chrome bunx playwright test e2e/object.spec.ts --grep passkey` | The address starts with C: it is a contract that the passkey controls. In [this transaction](https://stellar.expert/explorer/testnet/tx/329f8ffcf68c812e02f5844def28050c71b0c6e7bb9c80cbac22add615c64cb2) the live fee service sent the objection and paid for it |
| A changed table is noticed | Edit an amount in `data/comet/table.json`, then `bun run check-table data/comet/table.json data/comet/debts.csv` | The person and the problem |
| The contract keeps its money rules | `cargo test --locked` | 61 tests. One makes random calls in random order, and 14 are attacks from [our own security review](docs/REVIEW.md) |
| The tests would notice a broken contract | `bun run mutants` breaks a copy in 16 ways. It needs Rust and takes a few minutes | 16 of 16 were caught |
| Payouts are worked out twice | `bun run test` | A calculator with no shared code agrees on every Comet row |

</details>

## Architecture

![The recovery lead publishes the table, anyone deposits on Stellar, and USDC from another chain is minted in. The Soroban contract pays people who can receive, and people who cannot yet receive claim with one signature. Our service, or you, delivers and pays fees](docs/media/system.jpg)

![The parts of the system appear one by one around the contract](docs/media/architecture.webp)

The contract holds the money and applies the rule. Everything else can be replaced. The pages are static files that
read the network directly. One small service of ours, in `worker/`, does four things: it keeps published tables, so that
a link is enough to claim. It pays the network fee of a claim. It can write to people on Telegram when they have to do something. And it
looks at each of the 20 newest shared repayments every few minutes, and pays whoever can now be paid. Nobody has to trust it: the
contract knows the hash of the right table, the payee's signature covers the claim, and only the contract decides who
gets what.

| Path | What it is |
|---|---|
| `contracts/second-round` | The Soroban contract, for Protocol 30. `rule.rs` is the payout rule, `table.rs` checks rows. |
| `contracts/objections` | A second, small contract that keeps objections to a table. It holds no money, and the repayment does not depend on it. |
| `src/lib` | The client: build a table, deliver, claim |
| `src/cli` | The commands above |
| `web` | The site |
| `worker` | The service that keeps published tables, pays network fees, delivers by itself and sends alerts |
| `src/reference` | The separate calculator |
| `data/comet` | The real incident, with its sources |
| `docs` | [White paper](docs/whitepaper.pdf), [pitch deck](docs/pitch-deck.pdf), their [sources](docs/papers), [design](docs/DESIGN.md), [runbook](docs/RUNBOOK.md), [our security review](docs/REVIEW.md), [picture prompts](docs/brand/PROMPTS.md) |

Built with Rust and soroban-sdk 30, TypeScript, Bun, React, Vite, Cloudflare Workers, Sentry, the Varial wallet and Circle's CCTP.

## The site

- **Look up** an address: what it is owed, what it got, and what stops the rest. No wallet needed.
- **Try it**: run a whole repayment, and sign as someone who has no Stellar account. The page says which of its five
  parts it is on, with a bar and a clock. [A test](e2e/try.spec.ts) checks it on testnet.
- **Start one**: a recovery lead checks a table, publishes it, puts it online, and deposits money as it comes back, without
  the command line. They sign with Varial, Hana, Albedo, a throwaway key, or xBull, LOBSTR, Rabet, Klever or OneKey through
  [Stellar Wallets Kit](https://stellarwalletskit.dev). A practice table with MOCK money shows the
  whole path. [A test](e2e/start.spec.ts) does it on testnet every day. Once the table is online, the page writes a
  message for the people who are owed, with one button to copy it. It says where to look, by when to object, and that
  nobody will ask for a secret key. [A test](tests/unit/announce.test.ts) fixes its words.
- **Claim** from any repayment on testnet, with its link. The page checks the contract's code and the table's hash
  before your wallet opens. It refuses a pasted link that goes to another site, because [people who lost money are sent
  copies of recovery sites](https://www.ic3.gov/PSA/2026/PSA260720). [A test](tests/unit/link.test.ts) tries five look-alikes. You can sign with Varial, which was called Freighter, with Hana, or with Klever or OneKey through Stellar Wallets Kit. Our service pays the network fee. Afterwards it lists each payment you got, with its transaction.
  You can type your address or take it from a wallet with one press, which signs nothing. [A test](e2e/claim.spec.ts) does both.
- **Repayment**: open any repayment by its contract address. See who is still waiting, why, and what fixes it. One
  button sends everyone who can be paid their money, with no wallet. Another audits the repayment from the ledger. Or see what each person hurt in the Comet exploit
  would get next. Each table downloads as a spreadsheet with every decimal, where the page rounds to two.
  [A test](tests/unit/sheet.test.ts) fixes its columns. Repayments that leads shared are listed by the name each lead
  gave, and the page says that nobody checked those names.
- **Unclaimed**: real money from the Comet payout that is still waiting on the main network, and when the payer may
  take it back. You can practise collecting some on testnet with one signature and no account. A found balance comes with
  a calendar file that reminds its owner a week before that date, without Telegram. [A test](tests/unit/calendar.test.ts) fixes it.
- **Alerts**: a Telegram bot can write to someone when money waits for them that they have to do something for, and before the
  payer of the Comet payout may take theirs back. `/claim/` and `/unclaimed/` offer it when the service has a bot.
  A lead is told when someone objects to a table that can still change, and `/start/` offers that.
  [The tests](tests/unit/alerts.test.ts) use a stand-in for Telegram.
- **Return**: give each source its own address, send test XLM to it, and see whose share it raised. Or bring USDC from
  another chain straight into a repayment.
- **Check a table** against the records behind it, see which payments would be refused, and see whose line changed
  between two versions. The files stay in your browser. **Build a table** for any incident from a list of debts and the
  account that already paid some of them. **Object** in public to a table that has not locked yet.
- **On every page**: addresses copy with one press. A page prints black on white, without menus or buttons, for
  someone who keeps records. The foot links to the white paper, the design and the security limits.
  [Two tests](e2e/pages.spec.ts) check the printing and the links.

## Use it for your own repayment

[docs/RUNBOOK.md](docs/RUNBOOK.md) goes through it step by step on testnet.
[The site](https://second-round.adoranto737.workers.dev/start/) does the main steps in a browser, and the command line does all of them:

```bash
bun run build-table incident.json debts.csv table.json   # your records become a table
bun run check-table table.json debts.csv                 # anyone can compare the two
bun run compare-tables old.json new.json                 # whose line changed
bun run safety table.json                                # who could not be paid, and the XLM to set aside
bun run repay create table.json                          # publish it
bun run repay share <contract> table.json               # makes a link that is enough to claim
bun run repay deposit <contract> <asset> <amount>
bun run repay watch   <contract> table.json             # pays people as money and trustlines arrive
bun run repay claim   <contract> table.json             # for someone who could not be paid
bun run repay audit   <contract> table.json             # compares the contract with the ledger
bun run repay renew   <contract> table.json             # keeps the records for another 180 days
```

### For wallets and explorers

Any site can read the repayments that leads shared with the service. No key is needed, and every answer is JSON.

```bash
curl https://second-round.adoranto737.workers.dev/api/repayments              # contract addresses, newest first, and their names
curl https://second-round.adoranto737.workers.dev/api/repayments/<contract>   # state, lock time, what came back, who waits
curl https://second-round.adoranto737.workers.dev/api/tables/<tableHash>      # the published table, byte for byte
curl https://second-round.adoranto737.workers.dev/api/addresses/<address>     # what every shared repayment holds for one address
```

The last one is what a wallet needs to say "50 MOCK is waiting for you, and you have to add a trustline first". For each row
that names the address it gives what is owed, what was paid, what waits now, and `blockedBy`: `no account`, `no trustline`,
`frozen`, `full`, or nothing.

The service checks the contract's code and its table before it answers, as every page does, and reads the amounts from
testnet at most once a minute. [worker/status.ts](worker/status.ts) is the whole answer, and
[tests/unit/status.test.ts](tests/unit/status.test.ts) fixes its form. One network address may ask about 20 addresses a minute.

## What is real, and what is not

- **Real:** the contracts, the testnet transactions, Circle's test bridge between Arc and Stellar, and the Comet payments read from the public ledger.
- **Generated:** the glass objects and the coin are pictures made with an image model. The
  [prompts](docs/brand/PROMPTS.md) are here.
- **Mock:** the money. We only send an asset called MOCK, test XLM and test USDC. The demo's notice period is 20 seconds so that you
  do not have to wait. The default for a real run is 72 hours.
- **Not done:** this is hackathon software for testnet, so do not use it with real money. There is no independent audit
  and no mainnet deployment, and no recovery team has agreed to use this. We have no connection to the teams in the
  Comet incident.
- **Not tried:** Safari itself and real phones. [CI](https://github.com/LSUDOKO/second-round/actions/workflows/ci.yml) runs the
  browser tests a second time in WebKit, the engine of Safari, with the size and touch of an iPhone 15. The Varial extension was used by hand on the live site, by someone with no
  Stellar account. Hana, Klever and Rabet were tried on testnet with stand-ins ([one](e2e/object.spec.ts), [two](e2e/start.spec.ts)), not with the real extensions. OneKey, xBull and LOBSTR were not tried at all: the same few lines open them.
  The passkey account is OpenZeppelin's, through [Smart Account Kit](https://github.com/stellar/smart-account-kit), which says that it has had no outside review. We tried it with
  Chrome's stand-in for a passkey, not with a phone or a security key. The browser remembers the account for a week, and another
  browser makes a new one. A throwaway testnet account pays to create it, so it is for testnet only. With the real Albedo we made
  [this repayment](https://stellar.expert/explorer/testnet/contract/CBTO3SWJTIY7VSS4R3C5CJH65V5NAQBCB2DACFRL6F3LYCKBDWFPK3SP), and the rest of its page was tried with [a stand-in](e2e/start.spec.ts). No alert went through the real Telegram yet. Returns from another chain were made with real test USDC from Arc only. The other chains on
  the page have Circle's published addresses, but no money was sent from them. The page's request to a browser
  wallet was tested with a stand-in, not with a real extension.

The table is only as honest as the lead who publishes it. The contract proves that a row is in the table, not
that the table is right. More limits are in [docs/DESIGN.md](docs/DESIGN.md#known-limits).

## Why not something else?

| | How it differs | Better when |
|---|---|---|
| [Merkl](https://merkl.xyz) | The closest. It is live on Stellar and has posted [two compensation lists](https://api.merkl.xyz/v4/opportunities/9456670190204391350/campaigns) there, in September and November 2026. Its operator posts a new list for each round, and people claim. Here the debts are fixed once, and payments are pushed. | You trust one operator for every round, or the debts are not final yet |
| Claimable balances | Built into Stellar. Each round is a new set of balances, and people still have to collect them. | There is one payment, or you want unclaimed money back |
| OpenZeppelin's distributor | Marks a row as claimed once, so it cannot pay in rounds. | There is one payment to many people |
| Stellar Disbursement Platform | An organisation runs every payout. | You need identity checks or cash pickup |

### A second round, done two ways

Merkl's side comes from its own documentation, read on 26 December 2026. "Not found" means that we did not find it in the pages
listed in [its index](https://docs.merkl.xyz/llms.txt). [The page about Stellar](https://docs.merkl.xyz/merkl-mechanisms/non-evm/stellar)
does not list airdrops, so the steps below come from the general airdrop page. Merkl's own data shows that they exist there:
["earnUSDC compensation"](https://api.merkl.xyz/v4/opportunities/9456670190204391350/campaigns) was posted twice in 2026. Each time was a new file:
[42 addresses](https://storage.googleapis.com/airdrops/10600560527095572007.json) in September, and [48](https://storage.googleapis.com/airdrops/12140090789622065541.json) in November, of
which 10 were not in the first. The second file names 15 and 16 November, so it may be about another loss.

| | With a new Merkl list | With this contract |
|---|---|---|
| Who must act | The payer makes a new [airdrop campaign](https://docs.merkl.xyz/merkl-mechanisms/campaign-types/airdrop). Then each person claims, or [an operator](https://docs.merkl.xyz/earn-with-merkl/earning-with-merkl#operator-system-delegating-claim-rights) that they or Merkl approved. Merkl can also claim for people by itself, but [not on Stellar](https://docs.merkl.xyz/earn-with-merkl/autoclaim#pricing) | Someone deposits, and [anyone can deliver](#how-it-works). People who can receive do nothing |
| What they must compute | [A file with every address and its amount](https://docs.merkl.xyz/merkl-mechanisms/campaign-types/airdrop#json-airdrops). A way to have the first round subtracted from a debt: not found | Nothing new. [The rule](contracts/second-round/src/rule.rs) uses the locked table and the total that came in |
| What people have to trust again | The new file. Merkl also [posts a new root](https://docs.merkl.xyz/merkl-mechanisms/technical-overview#reward-updates), which anyone can [dispute for 1 to 2 hours](https://docs.merkl.xyz/merkl-mechanisms/technical-overview#disputes). After the campaign its creator can [move unclaimed money to another address](https://docs.merkl.xyz/distribute-with-merkl/campaign-management#-campaign-reallocation) | No new list. They still rely on the lead's first table, and on [a contract that no independent firm has reviewed](SECURITY.md) |
| What a person with no trustline does | Not found. [The page about Stellar](https://docs.merkl.xyz/merkl-mechanisms/non-evm/stellar) does not mention trustlines | Signs one claim. The contract opens the trustline [if its XLM budget still has enough](docs/DESIGN.md#contract-rules). [Example, by someone who had no account either](https://stellar.expert/explorer/testnet/tx/d4b853fe714d65a67603d3e0b6bd27322253e9e52713c68853402a88bd768e2a) |
| What anyone can check afterwards | The root on the ledger and [the reward file](https://docs.merkl.xyz/merkl-mechanisms/technical-overview#how-it-works), so who was given what. A check against the debts and the first round: not found | Who was paid what, and that it follows from the debts and the first round in the table: `bun run repay audit <contract> table.json` |

Second Round fits when the money comes back in parts, the debts are known, and people should not have to trust the
team again each time.

## Author

Made by **Arpit Singh**. MIT licence.

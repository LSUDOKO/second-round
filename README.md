<p align="center">
  <img src="web/public/icon.svg" alt="Second Round logo: two halves of a ring, one silver and one gold" width="96">
</p>

<h1 align="center">Second Round</h1>

<p align="center">
  <b>Repay the people hurt by an exploit on Stellar, as the stolen money comes back in pieces.</b><br>
  One published table. Every later payment counts what each person already got.
</p>

<p align="center">
  <a href="https://github.com/LSUDOKO/second-round/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/LSUDOKO/second-round/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/LSUDOKO/second-round/actions/workflows/testnet.yml"><img alt="Testnet run" src="https://github.com/LSUDOKO/second-round/actions/workflows/testnet.yml/badge.svg"></a>
  <a href="https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4"><img alt="Soroban contract on Stellar testnet" src="https://img.shields.io/badge/Soroban-testnet-ffc24a?labelColor=000000"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-c9ced5?labelColor=000000"></a>
</p>

<p align="center">
  <a href="https://second-round.adoranto737.workers.dev"><b>Website</b></a> ·
  <a href="https://second-round.adoranto737.workers.dev/try/"><b>Run a repayment in your browser</b></a> ·
  <a href="#for-judges">For judges</a> ·
  <a href="docs/DESIGN.md">Design</a> ·
  <a href="docs/RUNBOOK.md">Run your own</a>
</p>

<p align="center">
  <img src="docs/brand/banner.jpg" alt="Second Round: stolen money comes back in pieces. A broken glass coin, partly put back together with gold" width="100%">
</p>

## How to run

```bash
bun install && bun run demo
```

You need [Bun](https://bun.sh) 1.4 and nothing else: no key, no account, no Rust. In about two minutes it
repays four people on testnet over two recoveries, and prints a link for every transaction.

| On testnet | |
|---|---|
| Contract | [`CBJERH52...YW3WQ4`](https://stellar.expert/explorer/testnet/contract/CBJERH52G4AP6GH6IZZOVCAARJL2Y6UAF46GUUTZRZIJNQX52BYW3WQ4) |
| Opened an account and paid it, with one signature | [`d4b853fe...`](https://stellar.expert/explorer/testnet/tx/d4b853fe714d65a67603d3e0b6bd27322253e9e52713c68853402a88bd768e2a) |
| Paid four people in one transaction, with no signature from them | [`56312401...`](https://stellar.expert/explorer/testnet/tx/563124012a169208949d5019a6e259b5107088b8c4805d414114cc79b26a2976) |

`bun run verify` checks all of this against the code in this repository.

## See it work

![The landing page: a glass coin breaks, then comes back in three parts while four people are repaid](docs/media/story.gif)

The coin breaks into the amounts of the testnet run above. 80 comes back and only Ana and Ben get it. The next
80 goes to Cam and Dee, who were skipped. Then 120 is shared. The last 120 is still missing, so the coin stays
open. A test compares its pieces with the published table.

![A whole repayment on testnet from the browser, ending with all four people at 70 of 100](docs/media/repayment.gif)

A real run on testnet from the [Try it](https://second-round.adoranto737.workers.dev/try/) page. It took 101 seconds and
plays here about 10 times faster. This is [the contract it made](https://stellar.expert/explorer/testnet/contract/CDGYF4F5DOJUBOLKXSGC4ADP4MC2GQWOYFRSPCMIHX6OKE5IHBZ6W475).

| Look up what an address is owed | See what the next deposit would pay |
|---|---|
| ![Picking Dee shows 70 of 100 paid and what stops the rest](docs/media/look-up.gif) | ![Typing 60 shows 15 more for each person](docs/media/next-deposit.gif) |

| Bring in USDC that was burned on another chain | Audit a repayment to 570 people from the ledger |
|---|---|
| ![Bringing in 10 test USDC from Arc, which says that this money already arrived](docs/media/return.gif) | ![The audit answers Yes to five checks, one of them that 570 people were paid in 20 transactions](docs/media/audit.gif) |

Both were recorded on the live site. The audit took 9 seconds, and that wait is shortened. The USDC had already arrived,
and the page says so instead of bringing it in twice.

## For judges

| Criterion | What to look at | Check it yourself |
|---|---|---|
| **Working product** | One command, or one button on the site, runs a whole repayment on testnet. Someone with no Stellar account is paid with one signature. Money that is found on another chain comes back too. | `bun run demo`, `bun run cross-chain`, then `bun run verify`. Or press **Start the repayment** on the [site](https://second-round.adoranto737.workers.dev/try/) |
| **Innovation** | The debts are fixed once. Each later deposit first brings up the people an earlier round skipped, then shares the rest by what is still owed. Nobody posts a new list. Each source of money gets its own address of the contract, which Protocol 30 made possible, so everyone sees whose share it raised. | [`rule.rs`](contracts/second-round/src/rule.rs), [`returns.ts`](src/lib/returns.ts), and [how others differ](#why-not-something-else) |
| **Market fit** | A real incident on Stellar: 570 people are still owed BLND, and 106 of 113 undelivered payments were still waiting after two months. Stellar's own [security standards](https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices) ask DeFi teams for "a user restitution plan that the team can actually execute". | `bun run import-comet --live` reads them from the ledger. [What each person would get next](https://second-round.adoranto737.workers.dev/repayment/?table=comet) |
| **Code quality** | The payout rule is written twice, by code that shares nothing, and compared on every Comet row. The contract was broken in 16 ways on purpose, and the tests noticed each one. | `bun run check`, `bun run mutants`, and [CI](.github/workflows/ci.yml) |

## The problem

In August 2026 an attacker drained the BLND and USDC pool that Blend uses on Stellar. In October the team
paid people back in part. We read that payment from the ledger ([data](data/comet/README.md)):

- 36.0M BLND and 474.8K USDC are still owed, to 570 and 488 people.
- 113 payments could not be delivered, so they were left as claimable balances. Two months later, **106
  were still not collected**. The payer can take them back after 182 days.

If more money comes back, the team must work out every share again, count the first payment, and reach the
people who could not receive it. That is what this does.

## How it works

1. The recovery lead publishes a table: who is owed what, and what they already got. Everyone can check it
   during a notice period. Then it locks for good, and the lead has no power left.
2. Anyone can send recovered money to the contract. It refuses more than is owed.
3. Our service delivers the money of the 20 repayments that were shared last, and anyone can do the same for any
   repayment. People who can receive are paid without doing anything.
4. Someone with no trustline, or no account, signs once. The contract opens what is missing from a small
   XLM budget and pays them in the same transaction.

**People who were skipped go first.** New money brings them level with everyone else, and then the rest is
shared by what is still owed. Nobody has to post a new list for round three.

```mermaid
flowchart LR
    Lead -->|table, then locked| Contract
    Money[Recovered money] -->|deposit| Contract
    Contract -->|deliver, 60 people a transaction| Ready[People who can receive]
    Contract -->|claim, one signature| Missing[People with no account or trustline]
```

## The site

It is live at [second-round.adoranto737.workers.dev](https://second-round.adoranto737.workers.dev). To run your own copy,
use `bun install && bun run build && bun run preview` and open http://localhost:4180. The pages are static files that
read the network directly. One small service of ours, in `worker/`, does three things. It keeps published tables, so that
a link is enough to claim. It pays the network fee of a claim, so that a person with no XLM can make one. And it
looks at each of the 20 newest shared repayments every few minutes, and pays whoever can now be paid. Nobody has to trust it: the
contract knows the hash of the right table, the payee's signature covers the claim, and only the contract decides who
gets what.

- **Look up** an address: what it is owed, what it got, and what stops the rest. No wallet needed.
- **Try it**: run a whole repayment, and sign as someone who has no Stellar account.
- **Claim** from any repayment on testnet, with its link. The page checks the contract's code and the table's hash
  before Varial opens. Our service pays the network fee. Afterwards it lists each payment you got, with its transaction.
- **Repayment**: open any repayment by its contract address. See who is still waiting, why, and what fixes it. One
  button sends everyone who can be paid their money, with no wallet. Another audits the repayment from the ledger. Or see what each person hurt in the Comet exploit
  would get next.
- **Unclaimed**: real money from the Comet payout that is still waiting on the main network, and when the payer may
  take it back. You can practise collecting some on testnet with one signature and no account.
- **Return**: give each source its own address, send test XLM to it, and see whose share it raised. Or bring USDC from
  another chain straight into a repayment.
- **Check a table** against the records behind it, see which payments would be refused, and see whose line changed
  between two versions. The files stay in your browser. **Build a table** for any incident from a list of debts and the
  account that already paid some of them. **Object** in public to a table that has not locked yet.

## Check our claims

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
| A changed table is noticed | Edit an amount in `data/comet/table.json`, then `bun run check-table data/comet/table.json data/comet/debts.csv` | The person and the problem |
| The contract keeps its money rules | `cargo test --locked` | 61 tests. One makes random calls in random order, and 14 are attacks from [our own security review](docs/REVIEW.md) |
| The tests would notice a broken contract | `bun run mutants` breaks a copy in 16 ways. It needs Rust and takes a few minutes | 16 of 16 were caught |
| Payouts are worked out twice | `bun run test` | A calculator with no shared code agrees on every Comet row |

## Use it for your own repayment

[docs/RUNBOOK.md](docs/RUNBOOK.md) goes through it step by step on testnet.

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

## What is real, and what is not

- **Real:** the contracts, the testnet transactions, Circle's test bridge between Arc and Stellar, and the Comet payments read from the public ledger.
- **Generated:** the glass objects and the coin are pictures made with an image model. The
  [prompts](docs/brand/PROMPTS.md) are here.
- **Mock:** the money. We only send an asset called MOCK, test XLM and test USDC. The demo's notice period is 20 seconds so that you
  do not have to wait. The default for a real run is 72 hours.
- **Not done:** this is hackathon software for testnet, so do not use it with real money. There is no independent audit
  and no mainnet deployment, and no recovery team has agreed to use this. We have no connection to the teams in the
  Comet incident.
- **Not tried:** Safari and phones. The Varial extension was used by hand on the live site, by someone with no
  Stellar account. Returns from another chain were made with real test USDC from Arc only. The other chains on
  the page have Circle's published addresses, but no money was sent from them. The page's request to a browser
  wallet was tested with a stand-in, not with a real extension.

The table is only as honest as the lead who publishes it. The contract proves that a row is in the table, not
that the table is right. More limits are in [docs/DESIGN.md](docs/DESIGN.md#known-limits).

## Why not something else?

| | How it differs | Better when |
|---|---|---|
| [Merkl](https://merkl.xyz) | The closest. It is live on Stellar and has paid compensation lists there twice, in September and November 2026. Its operator posts a new list for each round, and people claim. Here the debts are fixed once, and payments are pushed. | You trust one operator for every round, or the debts are not final yet |
| Claimable balances | Built into Stellar. Each round is a new set of balances, and people still have to collect them. | There is one payment, or you want unclaimed money back |
| OpenZeppelin's distributor | Marks a row as claimed once, so it cannot pay in rounds. | There is one payment to many people |
| Stellar Disbursement Platform | An organisation runs every payout. | You need identity checks or cash pickup |

Second Round fits when the money comes back in parts, the debts are known, and people should not have to trust the
team again each time.

## In this repository

| Path | What it is |
|---|---|
| `contracts/second-round` | The Soroban contract, for Protocol 30. `rule.rs` is the payout rule, `table.rs` checks rows. |
| `contracts/objections` | A second, small contract that keeps objections to a table. It holds no money, and the repayment does not depend on it. |
| `src/lib` | The client: build a table, deliver, claim |
| `src/cli` | The commands above |
| `web` | The site |
| `worker` | The service that keeps published tables, pays network fees and delivers by itself |
| `src/reference` | The separate calculator |
| `data/comet` | The real incident, with its sources |
| `docs` | [Design](docs/DESIGN.md), [runbook](docs/RUNBOOK.md), [our security review](docs/REVIEW.md), [picture prompts](docs/brand/PROMPTS.md) |

`bun run check` runs every check that needs no network. The contract part needs Rust, which `rustup` installs at
the pinned version by itself.

MIT licence.

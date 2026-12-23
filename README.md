# Second Round

After an exploit on Stellar, stolen money often comes back in pieces. Second Round shares out each piece
to the people who are owed, and counts what they were already paid.

> Unaudited hackathon software, testnet only. Do not use it with real money.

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
3. Anyone can press deliver. People who can receive are paid without doing anything.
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

`bun install && bun run build && bun run preview`, then open http://localhost:4180. It is static files that read
testnet directly, with no server of ours behind them.

![The site showing what one person is owed, what they were paid, and what stops the rest](docs/site.png)

- **Look up** an address: what it is owed, what it got, and what stops the rest. No wallet needed.
- **Try it**: run a whole repayment, and sign as someone who has no Stellar account.
- **Claim** from any repayment on testnet, with its contract address and table file. The page checks the
  contract's code before Varial opens. On testnet a throwaway account pays the fee. Real money would need someone
  to pay it.
- **Repayment**: follow the money on testnet, or see what each person hurt in the Comet exploit would get next.
- **Check a table** against the records behind it. The files stay in your browser.

## Check our claims

| Claim | How to check it | Expect |
|---|---|---|
| It works from start to finish | `bun run demo` | A new contract and 9 linked transactions |
| The deployed code is this code, and the ledger shows who was paid what | `bun run verify` | PASS on every line, for two saved runs |
| It handles a real incident's size | The second run in `bun run verify`, or a new one with `bun run rehearse` | 570 throwaway accounts repaid in two rounds of 10 transactions. In round one 569 are paid, because one share rounds to zero |
| The Comet numbers come from the ledger | `bun run import-comet --live` | 506 BLND and 441 USDC payments |
| A changed table is noticed | Edit an amount in `data/comet/table.json`, then `bun run check-table data/comet/table.json data/comet/debts.csv` | The person and the problem |
| The contract keeps its money rules | `cargo test --locked` | 40 tests, one of them random calls in random order |
| The tests would notice a broken contract | `bun run mutants` breaks a copy in 16 ways. It needs Rust and takes a few minutes | 16 of 16 were caught |
| Payouts are worked out twice | `bun run test` | A calculator with no shared code agrees on every Comet row |

## Use it for your own repayment

[docs/RUNBOOK.md](docs/RUNBOOK.md) goes through it step by step on testnet.

```bash
bun run build-table incident.json debts.csv table.json   # your records become a table
bun run check-table table.json debts.csv                 # anyone can compare the two
bun run repay create table.json                          # publish it
bun run repay deposit <contract> <asset> <amount>
bun run repay deliver <contract> table.json
bun run repay claim <contract> table.json                # for someone who could not be paid
```

## What is real, and what is not

- **Real:** the contract, the testnet transactions, and the Comet payments read from the public ledger.
- **Mock:** the money. Every asset we send is called MOCK. The demo's notice period is 20 seconds so that you
  do not have to wait. The default for a real run is 72 hours.
- **Not done:** no audit, no mainnet deployment, and no recovery team has agreed to use this. We have no
  connection to the teams in the Comet incident.

The table is only as honest as the lead who publishes it. The contract proves that a row is in the table, not
that the table is right. More limits are in [docs/DESIGN.md](docs/DESIGN.md#known-limits).

## Why not something else?

| | How it differs | Better when |
|---|---|---|
| [Merkl](https://merkl.xyz) | The closest. It is live on Stellar and has paid a compensation list. Its operator posts a new list for each round, and people claim. Here the debts are fixed once, and payments are pushed. | You trust one operator for every round, or the debts are not final yet |
| Claimable balances | Built into Stellar. Each round is a new set of balances, and people still have to collect them. | There is one payment, or you want unclaimed money back |
| OpenZeppelin's distributor | Marks a row as claimed once, so it cannot pay in rounds. | There is one payment to many people |
| Stellar Disbursement Platform | An organisation runs every payout. | You need identity checks or cash pickup |

Second Round fits when the money comes back in parts, the debts are known, and people should not have to trust the
team again each time.

## In this repository

| Path | What it is |
|---|---|
| `contracts/second-round` | The Soroban contract, for Protocol 30. `rule.rs` is the payout rule, `table.rs` checks rows. |
| `src/lib` | The client: build a table, deliver, claim |
| `src/cli` | The commands above |
| `web` | The site |
| `src/reference` | The separate calculator |
| `data/comet` | The real incident, with its sources |
| `docs` | [Design](docs/DESIGN.md), [runbook](docs/RUNBOOK.md) |

`bun run check` runs every check that needs no network. The contract part needs Rust, which `rustup` installs at
the pinned version by itself.

MIT licence.

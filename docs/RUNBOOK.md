# Run a repayment

For the person leading a recovery. Everything here runs on testnet.

You can do steps 3 and 4 [on the site](https://second-round.adoranto737.workers.dev/start/) with a wallet: publish, share the
link, replace or cancel during the notice period, deposit, and add XLM. Try it there with the practice table first. The commands
below do the same, and also answer objections, count money that was sent straight to the contract, and renew records.

## 1. Write down who is owed what

`debts.csv` has one line per person and asset. Leave `pay_to` empty to pay the claimant directly.

```csv
asset,claimant,pay_to,owed,paid
USDC:GA5Z...,GABC...,,100,40
```

`incident.json` says where the numbers come from and what share the earlier round reached:

```json
{
  "name": "Pool incident, August 2026",
  "network": "testnet",
  "sources": ["https://..."],
  "excluded": [],
  "roundOne": { "USDC:GA5Z...": { "paid": "40", "of": "100" } }
}
```

- If an account already paid part of it, let the ledger say who got what. Leave out the `paid` column, and write this
  instead of `roundOne`: `"paidBy": { "payers": ["G..."], "from": "2026-10-23", "to": "2026-10-23" }`. The days are in
  UTC. The tool also lists what a person should look at, such as payments to someone who is not on your list.
- If nobody was paid yet, use `{ "paid": "0", "of": "1" }`.
- To leave someone out, add them to `excluded` with a reason. The reason is published.
- Count an uncollected claimable balance as paid. If you take it back, count it as unpaid.
- `examples/` has both files.

```bash
bun run build-table incident.json debts.csv table.json
bun run check-table table.json debts.csv   # or table.csv, which build-table writes if it used paidBy
```

The site does the same without installing anything: [build a table](https://second-round.adoranto737.workers.dev/check/?do=build).

### Rehearse before publishing

Have another person run `bun run pilot table.json debts.csv` against an independent copy of the approved records. Use the joined CSV when prior payments came from the ledger. Compare the file hashes and asset roots, review every exclusion, and keep two copies of the table. [Practice the review](PILOT.md) before using any case data.

## 2. Check the asset

Only Stellar assets work, not custom token contracts.

```bash
bun run safety table.json
```

This says which payments would be refused if they were sent now, how much XLM to set aside, and whether the issuer
can freeze accounts or take tokens back. An issuer that can do that can do it to the contract too.

If clawback is off, send one unit of the asset (0.0000001) to the contract right after you create it. The token
fixes the contract's clawback setting when it first holds a balance, so the issuer cannot claw back from it later.

## 3. Publish

The web form defaults to three days for an uploaded table. It reserves 30 seconds for the built-in practice exercise and asks the lead to confirm the source review for uploaded files. These controls apply to the form. The contract itself accepts a notice as short as one second.

Set a review deadline earlier than the on-chain lock. Name a person with access to the lead key who can act before that time. An objection records a dispute without pausing the lock. If eligibility is unresolved, cancel in time. If the correction is agreed, replace the table and notify everyone of the new deadline. Verify the transaction on the ledger before treating either action as complete.

```bash
export SECOND_ROUND_SECRET=...   # a testnet key that holds some XLM
bun run repay create table.json --notice 72 --budget 180
```

`--notice` is in hours and `--budget` in days. The budget opens accounts and trustlines, and what is left goes to
`--return-to` when it ends. Publish `table.json` where it will last. **Without that file nobody can be paid**,
because every payment needs a proof made from it. The contract stores its hash.

During the notice period, ask people to look themselves up, and to object if something is wrong. Send them
`/check/?do=object&contract=<contract>`. Someone who is missing from the table can object too, and nobody can delete
an objection. Read them and reply before the lock:

```bash
bun run repay objections <contract>
bun run repay answer <contract> <number> "You are right. A new table is coming."
```

An objection stops nothing by itself. If you replace the table, publish both files. `bun run compare-tables old.json
new.json` and the check page show everyone whose line changed. The lead can replace the table, which restarts the
clock, or cancel. After the lock nobody can change anything, and a mistake cannot be undone.

### Before signing a replacement

Compare [the effects on all payouts](REPLACEMENT.md), including untouched rows. The lead page previews the file before requesting a signature. Check changed destinations with the claimants and compare the independent reviewer’s summary if available. Confirm the new file hash and notice deadline on the ledger after submission. Notify everyone affected, including people whose own rows did not change.

## 4. Each time money comes back

```bash
bun run repay deposit <contract> USDC:GA5Z... 5000
bun run repay top-up <contract> 50
bun run repay deliver <contract> table.json
bun run repay status <contract> table.json
```

`deliver` pays 60 people in each transaction. It lists people who could not be paid and why. Their share waits.
Running it twice is safe: the second run pays nothing.

You can also leave this to a machine. Once `repay share` has put the table online, our service looks at the
repayment again and again and pays whoever can be paid, also someone who opens a trustline later. It looks after the
20 repayments that were shared last, and visits each of them about every five minutes. `bun run repay watch <contract> table.json` does the same from your own computer.

**To send alerts on Telegram** from your own copy of the service, make a bot with [@BotFather](https://t.me/BotFather) and give
its token to the service: `bunx wrangler@4.177.0 secret put TELEGRAM_TOKEN`. The service then tells Telegram where to send messages, the first
time someone opens `/api/alerts`. It uses the address in `SITE_URL` in `src/lib/endpoints.ts`. Without a token, the pages do
not offer alerts. If the token leaks, revoke it at @BotFather and set the new one.

**When the money is on another chain**, it has to be USDC, and the repayment has to owe USDC. Whoever holds it opens
`/return/`, chooses the chain and sends it with a browser wallet. If someone else has to finish it, they paste the
transaction into the same page. Never send it through Circle by hand: a burn that does not name Circle's forwarder on
Stellar as both the recipient and the caller is lost for good. The page fills in both, and first checks that the
repayment owes USDC and has room for the amount. This works on test networks
only, and only the way from Arc Testnet was tried with real transactions.

**Every five months**, run `bun run repay renew <contract> table.json`. The network archives a record that nobody
touched for a while, first after 120 days and after a renewal 180 days. Nothing is lost then, and claims still work,
but `status` and the audit stop until the records are back: `stellar contract restore` does that, one record at a time.

Someone who cannot receive yet can collect on the site: send them `/claim/?contract=<contract>`. Their account does not have to exist. The same from the command line:

```bash
export SECOND_ROUND_PAYEE_SECRET=...   # the key of the person who is owed
bun run repay claim <contract> table.json
```

| Token error | Meaning | What helps |
|---|---|---|
| 13 | No account, or no trustline | The person claims with one signature |
| 11 | The issuer froze the account | Only the issuer can lift it |
| 10 | The trustline is full, or the contract is short after a clawback | The person raises its limit, or someone sends the missing tokens to the contract |

The first payment to a person costs about 0.05 XLM in network fees, and later ones far less. Opening an account
and one trustline takes 1.5 XLM from the budget.

## If something goes wrong

| What happened | What to do |
|---|---|
| A wrong table, before the lock | `bun run repay replace <contract> table.json`, or `bun run repay cancel <contract>` |
| A wrong table, after the lock | It cannot be changed. Do not deposit. Create a new one |
| Tokens were sent straight to the contract | `bun run repay count <contract> <asset>` adds them to the pool. Anyone can |
| The budget period is over | `bun run repay end-budget <contract>` returns the XLM that is left |
| The network is busy | Run the command again. Paid rows are never paid twice |

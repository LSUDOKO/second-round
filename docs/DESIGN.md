# Design

Second Round repays a fixed list of people on Stellar as recovered money arrives in pieces. The recovery lead publishes a table of who is owed what. Each new deposit is shared out by one public rule, and anyone can send the payments.

Status: unaudited hackathon software for testnet. Do not use it with real money.

## Who it is for

- **The recovery lead**, after an exploit. They have a table of debts, some of it already paid, and money that will come back in several parts.
- **The person owed money**, who may have no trustline for the asset, or no account at all.

The model case is public. After the August 2026 Comet exploit, one partial payment went out on 23 October 2026. Its table still shows 36.0M BLND and 474.8K USDC owed. We are not connected to that team, and no team has agreed to use this.

## States and roles

```mermaid
stateDiagram-v2
    [*] --> Notice: create
    Notice --> Notice: replace_table (clock restarts)
    Notice --> Cancelled: cancel
    Notice --> Locked: time passes
    Locked --> Locked: deposit, count, deliver, claim
```

| Function | Who | When |
|---|---|---|
| `create` (constructor) | deployer | once |
| `replace_table`, `cancel` | lead | notice period only |
| `deposit`, `count`, `deliver` | anyone | after the lock, for good |
| `claim` | the payee signs, anyone sends | after the lock, for good |
| `top_up` | anyone | after the lock, until the XLM budget ends |
| `end_budget` | anyone; the rest goes to a fixed return address | after the budget ends |

The lead has no power after the lock. There is no pause, upgrade or withdrawal function. The cost is that a share whose account can never receive stays locked in the contract.

The notice period is not a vote. People can see the final table before deposits open. Only the lead can change it, and every change restarts the clock.

## The payout rule

Each row holds `owed`, `prior` (already paid before this contract) and `catch_up`. For one asset, `N` is the new money counted, `T` the total still owed and `C` the total catch-up.

```
due = floor(catch_up * min(N, C) / C)
    + floor((owed - prior - catch_up) * max(0, N - C) / (T - C))
```

A part with a zero denominator is zero. A payment is `due` minus what this contract already sent to that row.

**Catch-up goes first.** If round one skipped someone, or paid them less than the others, this step brings them level. Without it, new money meant for them is spread over everyone. It hardly matters in the Comet table, where undelivered payments count as paid: the whole catch-up is about 0.097 BLND and 0.078 USDC (`bun run import-comet`). `bun run taken-back` calculates how that changes if the payer takes those balances back first. The importer sets `catch_up = max(0, floor(level * owed) - prior)`, where `level` is the published share that round one reached.

## The table

One Merkle sum tree per asset. Amounts are `i64` in the token's smallest unit, and products use `i128`.

- Leaf: `sha256(0, claimant, pay_to, owed, prior, catch_up)`
- Node: `sha256(1, left hash, left owed, left catch-up, right hash, right owed, right catch-up)`
- Addresses are XDR, amounts are 8-byte big-endian, and empty places are zero leaves.
- The path gives the row number, and the row number is the key for the paid record.
- `claimant` is information. `pay_to` receives the money and is the only one who can sign a claim.

The contract proves that a row belongs to the published table and that provable rows never add up to more than the total. It cannot know whether a row is real, repeated or missing. The public checker compares the table with its sources, and anyone can run it.

`create` and `replace_table` check one sample row per asset, so a mistyped root, total or depth is refused before a deposit is possible.

## Contract rules

1. Accept only Stellar Asset Contracts. The XLM contract must be the native asset.
2. Refuse an empty import, a repeated asset, and a replacement with a different set of assets.
3. Bound the notice and budget periods, and refuse zero. The lead signs the creation, so nobody can publish in another team's name.
4. `deposit` takes at most what is still owed. `count` recognises tokens sent straight to the address; anything above the debt goes to the return address.
5. `deliver`: a bad proof reverts the batch. A refused transfer skips that row, and the event names the row and the token's error code. The paid record is written only after the transfer succeeds.
6. `claim` skips rows with nothing due before it touches a trustline or the budget. It fails unless it pays something in total. Without that check, empty claims from fresh addresses could drain the budget.
7. The budget pays for one account opening per address and one trustline per address and asset. The payee's own XLM is tried first.
8. The budget and an XLM repayment pool are separate counters.
9. Our error codes start at 101, because a token's own codes are below 100 and look the same to a caller.
10. One event per batch, not per row. The network's event limit is what caps the batch size.

## Objections

A table that only its author can question is not worth much. `contracts/objections` keeps what people say about a
table before it locks. The repayment does not know about it, so a mistake there cannot touch the money.

- An objection needs the signature of the address it names. That address does not have to be in the table.
- It is only taken while the table can still change, which the contract reads from the repayment itself.
- It stores the hash of the table it is about, so a reader can see whether the lead has changed the table since.
- Only the repayment's lead can answer. Nobody else can change or delete an objection. Its author can mark it as settled, or replace it with a new text, which also removes the answer.
- Each address has one objection for each repayment. This limits spam to one entry for each account, but does not stop it.
- Objections are numbered, so two that arrive in the same moment can collide, and the later one fails. Our service tries up to three times, and the browser up to six when it sends the call itself. Someone who objects from many new accounts all the time could still get in the way, so object early, not in the last minute.
- An answer belongs to a number, not to a text. An author can replace the text just before the answer arrives, so a lead should read the objection again after answering, or answer after the lock, when no text can change.
- The contract asks for the author's signature before it calls the repayment. A signature for a repayment with other code could therefore cover a transfer too. The site checks the code before it shows the form.
- An objection does not block the lock. If it did, one person could stop everyone's repayment.

## Alerts

The bot writes only when a person has to do something. Money that can arrive by itself arrives by itself.

- For repayments on testnet, the visit that delivers also looks for people who are blocked. It writes once for each new amount.
- For the Comet payout, a timer looks once an hour and writes 30, 7 and 1 days before the payer may take a balance back.
- A lead can ask too. While the table can still change, the visit counts the objections to it that the lead has not answered,
  and writes once for each new number. After the lock nobody can correct a table, so an objection that nobody read is lost.
  No word of an objection is in the message, because anyone can write one.
- Telegram was chosen because a link can carry an address, so asking for alerts is one press. Email would need a paid sender
  and a way to prove who owns an address.
- Anyone can publish a table with someone else's address in it. So of a lead's words only the token's
  code is in a message, called "a token called", and a chat gets at most three messages a day about repayments. A stranger
  could use up those three, and the message about a real repayment then comes a day later. Reminders about the Comet payout
  are not limited by that.
- Each visit sends at most ten messages and stops at the first one that Telegram does not answer, because payments wait for it.
- The list has room for 500 addresses, 5 for each chat.
- A failure at Telegram is logged without the token. It can hold up the next visit by a few seconds, not a payment that was made.

## Reading from outside

`/api/repayments` lists the repayments that were shared with the service, and `/api/repayments/<contract>` gives one of them
as JSON: its state, its lock time, and for each asset what is owed, what came back, what was paid and how many rows wait.

- It is for wallets and explorers, so any site may read it, and it needs no key.
- It answers only for repayments that were shared, so nobody can make the service read an unknown contract.
- One reading from testnet serves everyone who asks within a minute.
- It gives no row and no address but the lead's. The table itself is at `/api/tables/<hash>`, as before.
- `/api/addresses/<address>` answers the question a wallet has: what do the shared repayments hold for this address, and what
  stops it? It reads only the repayments whose table names the address, and one account from testnet, so it is limited like
  an upload. Everything in the answer is on the public ledger or in a published table.

## What the prototypes showed

Measured on testnet, Protocol 30, before this repository had code. Each result is one run.

| Question | Result |
|---|---|
| Does one bad row stop a batch? | No, for a missing trustline, a missing account, a frozen trustline and a full trustline |
| Rows in one transaction | 66 paid, 67 failed. We use 60, so 574 rows take 10 transactions |
| Cost of a row | About 0.052 XLM the first time, 0.0006 XLM in later rounds |
| Account, two trustlines and three payments with one signature | Works |
| Can an archived paid record lead to a second payment? | Not in any case tried on a private network |

A batch does fail as a whole if someone adds a trustline between simulation and sending. The client simulates, drops rows that would be skipped, simulates again, sends, and retries. The same happens if a deposit lands after the simulation and a row with nothing due becomes payable.

## Stack

| Part | Choice | Reason |
|---|---|---|
| Contract | Rust, `soroban-sdk` 30.0.0, Stellar CLI 30.0.1 | The event's versions |
| Scripts, tests, site | Bun 1.4.4, TypeScript | One runtime, no Node.js needed |
| Site | Vite and React, static files | It reads the network directly |
| Service | One Cloudflare Worker with one Durable Object | It keeps tables by hash, pays fees, and delivers with an alarm. Nothing has to trust it, and the site works without it |
| Client | `@stellar/stellar-sdk` 17.4.0 with generated bindings | |
| Wallets | `@stellar/varial-sdk`, and Hana through what it puts in the page | Both can sign one call that someone else sends, which a person with no XLM needs. A lead can also use Albedo, a website that signs whole transactions. `web/start/albedo.ts` speaks to it with the messages of its own library. A multi-wallet kit added 402 packages and 642 MB to every install |
| More wallets | Stellar Wallets Kit 2.8.0, one module for each wallet | It knows how to ask Klever, OneKey, xBull, LOBSTR and Rabet. We load one module when a person chooses that wallet, and not its window, which our content policy would block. The parts for hardware wallets, WalletConnect and other chains are replaced by an empty package in `package.json`, because we never load them and they bring known holes |
| Passkeys | Smart Account Kit 0.11.1, loaded only by `web/passkey.ts` | An account must exist before the network can check its signature, so a person with no account could not object. A contract that a passkey controls needs none, and the fee service already sends objections. `sendSigned` gives such a signer the whole entry, because it does not sign a hash the way an account does. We do not use the kit's index of accounts, so a browser that forgot the account makes a new one |
| Errors | Sentry, off unless a DSN is set | Expected errors are not sent. Addresses, keys and signatures are removed first |

We considered OpenZeppelin's Stellar distributor. It records "claimed" as yes or no per row, so it cannot pay in rounds, and its published version needs an older SDK.

## Similar work

| Project | What it does | What differs here |
|---|---|---|
| [Merkl](https://merkl.xyz) | Live on Stellar. Posted [two compensation lists](https://api.merkl.xyz/v4/opportunities/9456670190204391350/campaigns), in September and November 2026. The operator posts a new list each round and people claim | The debts are fixed once. Nobody posts a new list, and payments can be pushed to people |
| Claimable balances | Built into Stellar. Comet used them for people who could not receive | No shared debt table or rule for the next deposit |
| OpenZeppelin distributor | One claim per row | Counts earlier payments and pays in rounds |
| Stellar Disbursement Platform | An organisation sends payouts | Needs an operator for every round |

Merkl is the closest, so the README [walks through a second round done both ways](../README.md#a-second-round-done-two-ways), with a link for each fact. The main difference is where the memory is. A Merkl airdrop takes [a file of addresses and amounts](https://docs.merkl.xyz/merkl-mechanisms/campaign-types/airdrop#json-airdrops), so whoever writes the second file has to subtract the first round. Here the locked table and the rule do it. Merkl's documentation describes [a time in which anyone can dispute a new root](https://docs.merkl.xyz/merkl-mechanisms/technical-overview#disputes), and the creator of a campaign can [move money that nobody claimed](https://docs.merkl.xyz/distribute-with-merkl/campaign-management#-campaign-reallocation). This contract has neither: after the lock a mistake in the table stays, and so does a share that nobody can receive. Merkl is the better choice if one operator is trusted for every round, or if the debts are not final yet.

Ostium and Trevee repaid people in rounds on other chains, so rounds are not a new idea. Merkl's two lists were both called "earnUSDC compensation". The second file names 15 and 16 November, so it may be about another loss. We do not know what either loss was. We found no other repayment on Stellar with a second round, and no Stellar contract that fixes the debts, counts what was already paid and lets anyone deliver each new deposit up to the amount owed.

## Known limits

- The table is only as honest as the lead who publishes it.
- An issuer can freeze a token held by any address, including the contract. If it enabled clawback, it can take tokens back. Rows delivered first are then paid in full and later ones wait. `deposit` refuses to refill the gap, but tokens sent straight to the contract fill it.
- The contract cannot see payments made elsewhere. An open claimable balance is imported as paid, and listed. If the payer takes it back later, it still counts as paid, unless the table is built after that.
- If the table file is lost, nobody can prove a row. It is committed, attached to a release, and its hash is stored on-chain.
- A stolen payee key means a stolen payout.
- The contract accepts a notice period of one second. Read `config` before you trust a repayment: the notice, the lead and the return address.
- A hidden row can lock money even if every visible row is right. Rebuild the root from the file before the lock. `check-table` prints it.
- A claim is all or nothing. If one asset is refused, claim the others separately. The command does this.
- The budget cannot open a trustline for an asset whose issuer must approve each holder.
- The budget covers reserves only, and assumes a base reserve of 0.5 XLM. The person needs a little more XLM before they can send the money on.
- Someone owed almost nothing can still use the budget for an account and a trustline, once. Leave such debts out of the table, with a reason, if the budget is small.
- If XLM itself is repaid, use `deliver` first. It opens an account once at least 1 XLM is due.
- If another deposit lands first, a signed deposit that would reach the cap can fail. Nothing is lost, and it can be sent again.
- Tokens the contract was not created for cannot be recovered.
- YieldBlox's BLND-USDC pool token is a custom contract, so it is not supported.

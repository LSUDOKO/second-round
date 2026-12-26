# Build plan

At the end, a recovery lead can publish a debt table, lock it, and let anyone pay out each new deposit. A judge can clone the repository, run one command without a key, and see two rounds happen on testnet.

Design and reasons: [DESIGN.md](DESIGN.md). Each numbered item is one pull request. A box is ticked when its check has run on the submitted code.

```mermaid
flowchart LR
    P1[1 Plan] --> P2[2 Tools and CI]
    P2 --> P3[3 Proofs and rule]
    P3 --> P4[4 Lifecycle]
    P4 --> P5[5 Claim]
    P3 --> P6[6 Table tools]
    P5 --> P7[7 Demo and verify]
    P6 --> P7
    P6 --> P8[8 Ledger importer]
    P7 --> P9[9 Site]
    P8 --> P9
    P9 --> P10[10 Sentry]
    P10 --> P11[11 Docs and security]
    P11 --> P12[12 Release]
```

## 1. Plan and design

Files: `docs/`.
- [x] The design covers what the three prototypes showed, and `docs/REVIEW.md` covers every finding from the security review.

## 2. Tools and CI

Files: `Cargo.toml`, `rust-toolchain.toml`, `package.json`, `bun.lock`, `biome.json`, `tsconfig.json`, `.github/workflows/ci.yml`.
Change: an empty contract and an empty script build, lint and test the same way locally and in CI.
- [x] `bun run check` passes from a clean clone with Node.js off the PATH.
- [x] CI is green on the pull request.
- [x] A clean `bun install` takes under 60 seconds.

## 3. Proofs and the payout rule

Files: `contracts/second-round/src/{table,rule}.rs`, `src/lib/{table,rule}.ts`, `fixtures/`.
Change: Rust and TypeScript build the same tree and compute the same amounts.
- [x] Both languages read one fixture file and agree on every hash and amount.
- [x] Refused: any changed byte, a short or long proof, a wrong row number, a negative sum, an overflow.
- [x] Random tables: no row passes its debt, payments never pass deposits, and a fully funded table pays everyone exactly.
- [x] Skipped people are paid their catch-up before anyone else gets more.

## 4. Lifecycle

Files: `contracts/second-round/src/{lib,pool}.rs` and tests.
Change: create, replace, cancel, deposit, count, deliver. The hash of the table file is stored on-chain.
- [x] Every rule 1 to 5 in the design has a test that breaks it and is refused.
- [x] A batch with a row that cannot receive pays the others. That row is paid later, once it can.
- [x] Tokens sent straight to the address are counted: before the lock, after it, above the debt, and after a cancel.
- [x] Deposits split in different ways, and rows delivered in different orders, end at the same amounts.
- [x] Testnet: 60 rows in one transaction use under 95% of the event limit.

## 5. Claim and the XLM budget

Files: `contracts/second-round/src/claim.rs` and tests.
Change: one signature opens an account and trustlines and collects every asset owed.
- [x] An empty claim, and a claim where nothing is due, are refused and grant no XLM.
- [x] If someone else delivers one row first, the same signature still collects the rest.
- [x] Closing and reopening an account does not get a second grant.
- [x] A claim works with the payee's own XLM when the budget is empty or ended.
- [x] Nothing that needs a signature works without one.
- [x] A random sequence test holds the money rules after every call: solvency, caps, honest records, one grant per person, exact payment at full funding.

## 6. Table tools

Files: `src/cli/{build-table,check-table}.ts`, `src/reference/`, `src/generated/`.
Change: build a table from a CSV, and check a published table against its source.
- [x] The checker finds a repeated row, a phantom row, a wrong level and a changed amount.
- [x] The calculator in `src/reference` shares no code with `src/lib`; a test enforces it. Both agree on the Comet table.
- [x] Refused with a clear message: issuer as payee, muxed address.

## 7. Demo and verify

Files: `src/cli/{demo,verify}.ts`, `src/lib/client.ts`, `deployments/testnet.json`, committed wasm.
Change: `bun run demo` creates throwaway accounts and runs two full rounds on testnet. `bun run verify` checks the published instance and changes nothing.
- [x] The demo needs no key, account, Rust or Stellar CLI. It prints a link for every transaction.
- [x] The story shows a skipped person, a person with no account, a refused overpayment, and a second round.
- [x] Test assets are named MOCK wherever they appear. Real Comet rows are used only for calculation.
- [x] `verify` reads contract state and Horizon only, because the public RPC keeps about seven days of history.
- [x] If testnet is down, the demo says so and replays a saved run, labelled as a replay.
- [x] Three runs in a row pass. The slowest takes under three minutes.
- [x] Independent review of the repository against the event's criteria; the worst findings are fixed.

## 8. Ledger importer

Files: `src/cli/import-comet.ts`, `data/comet/`.
Change: read what was really paid from the ledger, not from a column in a file.
- [x] A saved snapshot makes it work offline. A live run gives the same totals or explains the difference.
- [x] It finds 506 BLND and 441 USDC payments on 23 October 2026, and lists the claimable balances still open.
- [x] Open balances are imported as paid. Balances taken back are imported as unpaid.

## 9. Site

Files: `web/`, `wrangler.jsonc`, `e2e/`.
Change: look up an address without a wallet, claim with a wallet or a throwaway key, and follow an incident.
- [x] The first screen says what it does and lets you look up an address.
- [x] Each person sees what they are owed, what was paid, and what stops the rest.
- [x] A browser test does lookup and table check offline, and one claim on testnet.
- [x] Works with a keyboard and at 360 pixels wide. No serious accessibility finding.
- [x] The landing page loads no Stellar SDK and sends under 100 kB of compressed JavaScript.

## 10. Sentry

Files: `src/lib/{errors,monitoring}.ts` and one entry per runtime.
Change: real bugs are reported. Expected errors get a plain sentence and are not sent.
- [x] Without a DSN, nothing leaves the machine.
- [x] Planted addresses, keys and signatures are absent from the raw bytes sent.
- [x] A test error arrives in the real project with a readable stack trace.

## 11. Documentation and security

Files: `README.md`, `AGENTS.md`, `SECURITY.md`, `docs/RUNBOOK.md`.
Change: someone new understands it in a minute and can check every claim.
- [x] The README opens with what it is, who it is for, the command, the contract ID and the main transactions.
- [x] A claims table gives each claim a command or link and the expected result. Each one is run.
- [x] A section lists what is real, what is mock and what is not done.
- [x] A clean container with only Bun runs the README's commands.
- [x] Security review of the final code. Nothing serious is left open.
- [x] A second review against the event's criteria, by an AI reviewer who had not seen the project.

## 12. Release

- [x] The published instance is locked and has completed two rounds.
- [x] A script shows that the deployed code hash equals the committed wasm.
- [x] No secret or private path in the files or history.
- [ ] CI is green on the submitted commit, which has a tagged release.
- [x] A video under two minutes shows the real product.

## 13. After the first release

One pull request each, from 24 December 2026.
- [x] A page for any repayment, with who could not be paid, why, and what fixes it.
- [x] A button that delivers, and a service that counts and delivers by itself.
- [x] A link is enough to claim, and our service pays the network fee.
- [x] Payments that would be refused are found before the table locks.
- [x] An audit from the ledger's own transfers, by a separate calculator.
- [x] An address for each source of money, with a receipt of whose share it raised.
- [x] A table for any incident from a list of debts and the account that paid.
- [x] Objections before the lock, in a second contract. The first one did not change.
- [x] The difference between two versions of a table.
- [x] USDC from another chain, burned on Arc Testnet and minted into a repayment.
- [x] A list of each payment a person got, and records that can be kept longer.
- [x] A second wallet, Hana, next to Varial.
- [x] A page where a recovery lead starts and runs a repayment.
- [x] Alerts on Telegram for people who have to do something to get their money.

## Terms the README uses, with proof beside each

| Term | Proof |
|---|---|
| Soroban, Protocol 30 | Contract ID, SDK version, addresses that start with W |
| Cross-Chain Transfer Protocol (CCTP) | `bun run verify` reads what Circle signed and what was minted |
| Stellar Asset Contract, trustline, sponsored onboarding | The one-signature claim transaction |
| Merkle sum tree, pro rata | Fixture tests, `bun run check-table` |
| Claimable balance, partial restitution | The Comet importer's output |
| Second round | Two delivery transactions on one instance |

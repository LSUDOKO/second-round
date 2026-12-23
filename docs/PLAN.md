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
- [ ] The design covers every finding from the security review and the three prototypes.

## 2. Tools and CI

Files: `Cargo.toml`, `rust-toolchain.toml`, `package.json`, `bun.lock`, `biome.json`, `tsconfig.json`, `.github/workflows/ci.yml`.
Change: an empty contract and an empty script build, lint and test the same way locally and in CI.
- [ ] `bun run check` passes from a clean clone with Node.js off the PATH.
- [ ] CI is green on the pull request. A deliberate lint error turns it red.
- [ ] A clean `bun install` takes under 60 seconds.

## 3. Proofs and the payout rule

Files: `contracts/second-round/src/{table,rule}.rs`, `src/lib/{table,rule}.ts`, `fixtures/`.
Change: Rust and TypeScript build the same tree and compute the same amounts.
- [ ] Both languages read one fixture file and agree on every hash and amount.
- [ ] Refused: any changed byte, a short or long proof, a wrong row number, a negative sum, an overflow.
- [ ] Random tables: no row passes its debt, payments never pass deposits, and a fully funded table pays everyone exactly.
- [ ] Skipped people are paid their catch-up before anyone else gets more.

## 4. Lifecycle

Files: `contracts/second-round/src/{lib,pool}.rs` and tests.
Change: create, replace, cancel, deposit, count, deliver. The hash of the table file is stored on-chain.
- [ ] Every rule 1 to 5 in the design has a test that breaks it and is refused.
- [ ] A batch with a row that cannot receive pays the others. That row is paid later, once it can.
- [ ] Tokens sent straight to the address are counted: before the lock, after it, above the debt, and after a cancel.
- [ ] Deposits split in different ways, and rows delivered in different orders, end at the same amounts.
- [ ] Testnet: 60 rows in one transaction use under 95% of the event limit.

## 5. Claim and the XLM budget

Files: `contracts/second-round/src/claim.rs` and tests.
Change: one signature opens an account and trustlines and collects every asset owed.
- [ ] An empty claim, and a claim where nothing is due, are refused and grant no XLM.
- [ ] If someone else delivers one row first, the same signature still collects the rest.
- [ ] Closing and reopening an account does not get a second grant.
- [ ] A claim works with the payee's own XLM when the budget is empty or ended.
- [ ] A copied signature fails with a changed contract, row, asset, limit or network, after expiry, and when used twice.
- [ ] A random sequence test covers every function and holds the eight money rules: solvency, cap, row bound, honest record, order, exactness, isolation, budget.

## 6. Table tools

Files: `src/cli/{build-table,check-table}.ts`, `src/reference/`, `src/generated/`.
Change: build a table from a CSV, and check a published table against its source.
- [ ] The checker finds a repeated row, a phantom row, a wrong level and a changed amount.
- [ ] The calculator in `src/reference` shares no code with `src/lib`; a test enforces it. Both agree on the Comet table.
- [ ] Refused with a clear message: issuer or contract as payee, muxed address, clawback asset.

## 7. Demo and verify

Files: `src/cli/{demo,verify}.ts`, `src/lib/client.ts`, `deployments/testnet.json`, committed wasm.
Change: `bun run demo` creates throwaway accounts and runs two full rounds on testnet. `bun run verify` checks the published instance and changes nothing.
- [ ] The demo needs no key, account, Rust or Stellar CLI. It prints a link for every transaction.
- [ ] The story shows a skipped person, a person with no account, a refused overpayment, and a second round.
- [ ] Test assets are named MOCK wherever they appear. Real Comet rows are used only for calculation.
- [ ] `verify` reads contract state and Horizon only, because the public RPC keeps about seven days of history.
- [ ] If testnet is down, the demo says so and replays a saved run, labelled as a replay.
- [ ] Three runs in a row pass. The slowest takes under three minutes.
- [ ] Independent review of the repository against the event's criteria; the worst findings are fixed.

## 8. Ledger importer

Files: `src/cli/import-comet.ts`, `data/comet/`.
Change: read what was really paid from the ledger, not from a column in a file.
- [ ] A saved snapshot makes it work offline. A live run gives the same totals or explains the difference.
- [ ] It finds 506 BLND and 441 USDC payments on 23 October 2026, and lists the claimable balances still open.
- [ ] Open balances are imported as paid. Balances taken back are imported as unpaid.

## 9. Site

Files: `web/`, `wrangler.jsonc`, `e2e/`.
Change: look up an address without a wallet, claim with a wallet or a throwaway key, and follow an incident.
- [ ] The first screen says what it does and lets you look up an address.
- [ ] Each person sees what they are owed, what was paid, and what stops the rest.
- [ ] A browser test does lookup and table check offline, and one claim on testnet.
- [ ] Works with a keyboard and at 360 pixels wide. No serious accessibility finding.
- [ ] The landing page loads no Stellar SDK and sends under 100 kB of compressed JavaScript.

## 10. Sentry

Files: `src/lib/{errors,monitoring}.ts` and one entry per runtime.
Change: real bugs are reported. Expected errors get a plain sentence and are not sent.
- [ ] Without a DSN, nothing leaves the machine.
- [ ] Planted addresses, keys and signatures are absent from the raw bytes sent.
- [ ] A test error arrives in the real project with a readable stack trace.

## 11. Documentation and security

Files: `README.md`, `AGENTS.md`, `SECURITY.md`, `docs/THREAT-MODEL.md`, `docs/RUNBOOK.md`.
Change: someone new understands it in a minute and can check every claim.
- [ ] The README opens with what it is, who it is for, the command, the contract ID and the main transactions.
- [ ] A claims table gives each claim a command or link and the expected result. Each one is run.
- [ ] A section lists what is real, what is mock and what is not done.
- [ ] A clean container with only Bun runs the README's commands.
- [ ] Security review of the final code. Nothing serious is left open.
- [ ] Second independent review against the event's criteria.

## 12. Release

- [ ] The published instance is locked and has completed two rounds.
- [ ] A script shows that the deployed code hash equals the committed wasm.
- [ ] No secret, private path or personal detail in the files or history.
- [ ] CI is green on the submitted commit, which has a tagged release.
- [ ] A video under two minutes shows the real product.

## Terms the README uses, with proof beside each

| Term | Proof |
|---|---|
| Soroban, Protocol 30 | Contract ID, SDK version |
| Stellar Asset Contract, trustline, sponsored onboarding | The one-signature claim transaction |
| Merkle sum tree, pro rata | Fixture tests, `bun run check-table` |
| Claimable balance, partial restitution | The Comet importer's output |
| Second round | Two delivery transactions on one instance |

# Working on this repository

For people and coding agents.

- Use Bun, not Node.js. `bun install`, then `bun run check` runs every check that needs no network.
- The contract needs Rust and `wasm32v1-none`, which `rust-toolchain.toml` pins. Building the wasm also needs
  Stellar CLI 30.0.1.

- The site is in `web/`. `bun run dev` starts it. Its browser tests need a build first:
  `bun run build && PW_CHANNEL=chrome bun run e2e`. `bun run e2e:testnet` makes one real repayment.
- The first page and the look-up page must not import the Stellar SDK. Browser tests enforce it.
- Only `web/landing.tsx` may import `web/motion.ts`, because GSAP would make every other page heavier.
- The site's policy blocks `data:` URLs, so images and fonts are files.
- The coin's parts are the amounts of the saved testnet run. `tests/unit/shards.test.ts` compares them.

- `worker/` is the service behind `/api/`: published tables, network fees, and a round every few minutes that counts
  and delivers. `bun run build && bunx wrangler@4.177.0 dev` runs it with the site.
- Stellar Wallets Kit is only loaded by `web/kit.ts`, one module for each wallet. `stubs/unused` stands in for the parts of it
  that we never load. `bun audit` must stay empty.
- Smart Account Kit is only loaded by `web/passkey.ts`, for objections. It is unaudited, so it stays on testnet.
- `viem` is only for the other side of a bridge. The return page loads it when someone sends with a wallet.

- `bun run release` builds the site, sends its source maps to Sentry and publishes it. It needs `VITE_SENTRY_DSN`
  and a login for Sentry and Cloudflare. Without a DSN the site cannot report errors at all.

## Where a rule lives

| Rule | Contract | Client | Kept the same by |
|---|---|---|---|
| Who gets how much | `rule.rs` | `src/lib/rule.ts` | `fixtures/table.json`, `src/reference/calculator.ts` |
| How a row is proved | `table.rs` | `src/lib/table.ts` | `fixtures/table.json` |
| What an error means | `error.rs` | `src/lib/errors.ts` | `tests/unit/errors.test.ts` |

- `src/reference` must not import from `src/lib`. A test enforces it, because its job is to disagree when we
  are wrong.
- If you change the payout rule or the tree on purpose, change both sides, then run
  `UPDATE_FIXTURES=1 bun test tests/unit`.

## After changing the contract

1. `stellar contract build --locked`, then copy the wasm to `deployments/second_round.wasm`.
2. `bun run generate` rewrites `src/generated`. Do not edit that folder by hand.
3. `bun run demo --save` publishes a new run, and `bun run verify` checks it.
4. `bun run rehearse` does the same at full size and saves it for `verify`.

CI fails if the committed wasm or client does not match the source.

## Rules

- Testnet only. Every asset we create is called MOCK.
- `contracts/second-round` is frozen, because saved runs prove its exact code. New rules go into another contract.
- Do not claim something in the README unless a command or link beside it shows it.
- A failure that a person can fix is a `UserError` or a `TableError`. Anything else is a bug and is reported.

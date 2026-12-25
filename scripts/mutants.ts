import { cp, rm } from "node:fs/promises";

/** Breaks a copy of the contract in known ways, and checks that a test notices each one. */
const ROOT = `${import.meta.dir}/..`;
const COPY = `${ROOT}/target/mutants`;

const MUTANTS: [file: string, from: string, to: string, meaning: string][] = [
  ["claim", "if !paid_any {", "if false {", "an empty claim uses the budget"],
  [
    "claim",
    "if amount == 0 {\n            continue;",
    "if amount == 0 {\n            panic_with_error!(env, RepayError::NothingDue);",
    "a delivered row spoils a claim",
  ],
  ["claim", "state::is_granted(env, &grant) || ", "", "the budget helps the same address twice"],
  ["claim", "if row.pay_to != pay_to {", "if false {", "someone claims for another person"],
  ["claim", "if self.given > self.limit {", "if false {", "the signer's limit is ignored"],
  [
    "claim",
    "available: if open { state::budget(env) } else { 0 }",
    "available: state::budget(env)",
    "the budget is used after it ended",
  ],
  [
    "lib",
    "state::budget(&env)\n        } else {",
    "0\n        } else {",
    "the XLM budget is counted as a repayment",
  ],
  [
    "lib",
    "let taken = amount.min(table.owed - pool.counted);",
    "let taken = amount;",
    "a deposit is larger than the debt",
  ],
  [
    "lib",
    "if save_tables(&env, imports) != config.assets {",
    "let _ = save_tables(&env, imports);\n        if false {",
    "a replacement drops an asset",
  ],
  ["lib", "setup.lead.require_auth();", "", "someone publishes in the lead's name"],
  [
    "pay",
    "send(env, asset, &row.pay_to, amount as i128)?;",
    "let _ = send(env, asset, &row.pay_to, amount as i128);",
    "a refused payment is recorded as paid",
  ],
  [
    "table",
    "(owed >= catch_up && catch_up >= 0)",
    "(owed >= catch_up)",
    "a negative sum hides debt",
  ],
  [
    "table",
    "(owed >= catch_up && catch_up >= 0)",
    "(owed >= 0 && catch_up >= 0)",
    "a hidden row soaks up deposits",
  ],
  ["table", "&& top.owed == self.owed", "", "the total is not checked"],
  [
    "state",
    "env.ledger().timestamp() >= self.locks_at",
    "env.ledger().timestamp() > self.locks_at",
    "the lock is a second late",
  ],
  [
    "rule",
    "let first = counted.min(table.catch_up);",
    "let first = 0;",
    "skipped people are not paid first",
  ],
];

await rm(COPY, { recursive: true, force: true });
for (const path of [
  "Cargo.toml",
  "Cargo.lock",
  "rust-toolchain.toml",
  "contracts",
  "deployments",
  "fixtures",
]) {
  await cp(`${ROOT}/${path}`, `${COPY}/${path}`, { recursive: true });
}

// The random test is slow, and the others must be enough without it.
const test = () =>
  Bun.spawnSync(
    ["cargo", "test", "--locked", "--quiet", "-p", "second-round", "--", "--skip", "sequence"],
    {
      cwd: COPY,
      env: { ...process.env, CARGO_TARGET_DIR: `${ROOT}/target/mutants-build` },
    },
  );

// Without this, a copy that does not compile looks like tests that noticed nothing.
const whole = test();
if (!whole.success) throw new Error(`The unbroken copy fails:\n${whole.stderr}${whole.stdout}`);

let missed = 0;
for (const [name, from, to, meaning] of MUTANTS) {
  const file = Bun.file(`${COPY}/contracts/second-round/src/${name}.rs`);
  const code = await file.text();
  if (code.split(from).length !== 2) throw new Error(`Update this script: ${meaning}`);
  await file.write(code.replace(from, () => to));
  const tests = test();
  await file.write(code);
  const caught = tests.stdout.toString().includes("test result: FAILED");
  if (!caught) missed++;
  console.log(`${caught ? "CAUGHT" : "MISSED"}  ${meaning}`);
}
console.log(`\n${MUTANTS.length - missed} of ${MUTANTS.length} were caught`);
if (missed) process.exit(1);

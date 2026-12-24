import { expect, test } from "bun:test";
import { StrKey } from "@stellar/stellar-sdk";
import { due } from "../../src/lib/rule";
import { buildTable, type Row } from "../../src/lib/table";

// The contract's tests read this file too. Rewrite it with: UPDATE_FIXTURES=1 bun test
const FIXTURE = new URL("../../fixtures/table.json", import.meta.url);

const account = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const contract = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const row = (claimant: string, payTo: string, owed: bigint, prior = 0n, catchUp = 0n): Row => ({
  claimant,
  payTo,
  owed,
  prior,
  catchUp,
});

const rows = [
  row(account(1), account(1), 1000n, 400n),
  row(account(2), account(2), 7n, 0n, 2n),
  row(contract(3), account(3), 333n, 0n, 133n),
  row(account(4), account(5), 90n, 36n),
  row(account(5), account(5), 2n ** 60n, 2n ** 59n, 1n),
];

test("the shared fixture is up to date", async () => {
  const { table, proof } = buildTable(rows);
  const counted = [0n, 1n, table.catchUp, table.catchUp + 1n, table.owed / 3n, table.owed];
  const built = {
    root: Buffer.from(table.root).toString("hex"),
    depth: table.depth,
    owed: `${table.owed}`,
    catchUp: `${table.catchUp}`,
    rows: rows.map((r, i) => ({
      claimant: r.claimant,
      payTo: r.payTo,
      owed: `${r.owed}`,
      prior: `${r.prior}`,
      catchUp: `${r.catchUp}`,
      proof: Buffer.from(proof(i)).toString("hex"),
      due: Object.fromEntries(counted.map((n) => [`${n}`, `${due(table, r, n)}`])),
    })),
  };
  if (process.env.UPDATE_FIXTURES) await Bun.write(FIXTURE, `${JSON.stringify(built, null, 2)}\n`);
  expect(await Bun.file(FIXTURE).json()).toEqual(built);
});

test("a table that cannot be right is refused", () => {
  const me = account(1);
  expect(() => buildTable([])).toThrow("at least one row");
  expect(() => buildTable([row(me, me, 5n, 5n)])).toThrow("do not fit");
  expect(() => buildTable([row(me, me, 5n, -1n)])).toThrow("do not fit");
  expect(() => buildTable([row(me, me, 5n, 1n, 5n)])).toThrow("do not fit");
  expect(() => buildTable([row(me, me, 2n ** 63n)])).toThrow("do not fit");
  expect(() => buildTable([row(me, me, 2n ** 62n), row(me, me, 2n ** 62n)])).toThrow(
    "more than a Stellar balance",
  );
  expect(() => buildTable([row(me, me, 5n)]).proof(1)).toThrow("no row 1");
});

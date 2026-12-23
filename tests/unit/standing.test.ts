import { expect, test } from "bun:test";
import type { Account } from "../../web/chain";
import { standing } from "../../web/standing";
import { TESTNET } from "../../web/tables";

const debts = TESTNET.table.assets[0] as (typeof TESTNET.table.assets)[0];
const row = debts.rows[3] as (typeof debts.rows)[0]; // Dee: owed 100, nothing paid before
const issuer = debts.asset.split(":")[1];
const line = { asset_code: "MOCK", asset_issuer: issuer, balance: "5", limit: "1000" };

const dee = (account: Account | undefined, counted: bigint, paid: bigint, payTo = row.payTo) =>
  standing({
    debts,
    row: { ...row, payTo },
    index: 3,
    pool: { counted, delivered: 0n, paid: [0n, 0n, 0n, paid] },
    account,
  });

test("what is due, and what is still missing", () => {
  expect(dee(undefined, 800000000n, 0n)).toMatchObject({ due: 400000000n, missing: 600000000n });
  expect(dee(undefined, 800000000n, 400000000n)).toMatchObject({ due: 0n, state: "waiting" });
  expect(dee(undefined, debts.owed, 1000000000n)).toMatchObject({ due: 0n, state: "finished" });
});

test.each([
  ["no account", undefined, "no account"],
  ["no trustline", { balances: [{ balance: "1" }] }, "no trustline"],
  ["a namesake token", { balances: [{ ...line, asset_issuer: "GOTHER" }] }, "no trustline"],
  ["frozen", { balances: [{ ...line, is_authorized: false }] }, "frozen"],
  ["full", { balances: [{ ...line, limit: "44.9999999" }] }, "too low"],
  ["just enough room", { balances: [{ ...line, limit: "45" }] }, "Nothing stops"],
])("what stops a payment: %s", (_, account, reason) => {
  expect(dee(account, 800000000n, 0n).reason).toContain(reason);
});

test("a contract needs no account or trustline", () => {
  expect(dee(undefined, 800000000n, 0n, TESTNET.contract).state).toBe("ready");
});

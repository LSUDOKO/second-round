import { expect, test } from "bun:test";
import saved from "../../deployments/testnet.json";
import { parseTable } from "../../src/lib/file";
import { toPools } from "../../src/lib/repayment";
import { buildTable } from "../../src/lib/table";
import { toStanding, toStatus } from "../../worker/status";

const text = await Bun.file("deployments/testnet-table.json").text();
const table = parseTable(text);
const [code, issuer] = (table.assets[0]?.asset ?? "").split(":");
const trust = { asset_code: code, asset_issuer: issuer };

test("a status says what came back, what was paid and who still waits", () => {
  const [pool] = toPools(table);
  if (!pool) throw new Error("The saved table is empty");
  const { table: built } = buildTable(pool.rows);
  const paid = pool.rows.map(() => 0n);
  const state = { ...built, counted: 2_000_000_000n, delivered: 0n, paid };
  const config = { lead: "GLEAD", locks_at: 1_000n, cancelled: false };
  const status = toStatus(saved.contract, text, table, config, [state], new Date(2_000_000));
  expect(status).toMatchObject({
    contract: saved.contract,
    network: "testnet",
    state: "locked",
    lead: "GLEAD",
    locksAt: "1970-01-01T00:16:40.000Z",
    assets: [{ cameBack: "200", paidOut: "0", people: 4, waiting: 4 }],
  });
  expect(status.table).toEndWith(`/api/tables/${status.tableHash}`);
  expect(status.claim).toEndWith(`/claim/?contract=${saved.contract}`);

  const before = toStatus(saved.contract, text, table, config, [state], new Date(0));
  expect(before.state).toBe("notice");
  const stopped = { ...config, cancelled: true };
  expect(toStatus(saved.contract, text, table, stopped, [state]).state).toBe("cancelled");
  // Someone who has what is due is not waiting.
  const all = { ...state, counted: 0n };
  expect(toStatus(saved.contract, text, table, config, [all]).assets[0]?.waiting).toBe(0);
});

test("an address learns what it is owed, what it got, and what stops the rest", () => {
  const [pool] = toPools(table);
  const [first, second] = pool?.rows ?? [];
  if (!pool || !first || !second) throw new Error("The saved table is too small");
  const { table: built } = buildTable(pool.rows);
  const paid = pool.rows.map((_, i) => (i === 0 ? 300_000_000n : 0n));
  const pools = [{ ...built, counted: 2_000_000_000n, delivered: 300_000_000n, paid }];
  const config = { lead: "GLEAD", locks_at: 1_000n, cancelled: false };
  const reading = { status: toStatus(saved.contract, text, table, config, pools), table, pools };
  const holds = { balances: [{ ...trust, balance: "0", limit: "1000", is_authorized: true }] };

  const got = toStanding(reading, first.payTo, new Map([[first.payTo, holds]]));
  expect(got).toMatchObject({ contract: saved.contract, state: "locked" });
  expect(got.rows).toEqual([
    expect.objectContaining({ paid: "30", waiting: "0", blockedBy: null, payTo: first.payTo }),
  ]);
  // The second person has no account, so their money waits for them to act.
  const [row] = toStanding(reading, second.payTo, new Map()).rows;
  expect(row).toMatchObject({ paid: "0", blockedBy: "no account" });
  expect(Number(row?.waiting)).toBeGreaterThan(0);
  expect(toStanding(reading, "GSOMEONEELSE", new Map()).rows).toEqual([]);
});

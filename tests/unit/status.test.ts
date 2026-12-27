import { expect, test } from "bun:test";
import saved from "../../deployments/testnet.json";
import { parseTable } from "../../src/lib/file";
import { toPools } from "../../src/lib/repayment";
import { buildTable } from "../../src/lib/table";
import { toStatus } from "../../worker/status";

const text = await Bun.file("deployments/testnet-table.json").text();
const table = parseTable(text);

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

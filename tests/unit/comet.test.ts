import { expect, test } from "bun:test";
import { toIncident } from "../../src/comet/entitlements";
import { ifTakenBack } from "../../src/comet/taken-back";
import { problems } from "../../src/lib/check";
import { parseDebts, toCsv, toTable } from "../../src/lib/debts";
import { parseTable, toJson } from "../../src/lib/file";
import { type Payment, received, toPayments } from "../../src/lib/payouts";
import { due } from "../../src/lib/rule";
import { buildTable } from "../../src/lib/table";
import { shares } from "../../src/reference/calculator";

const read = (name: string) => Bun.file(new URL(`../../data/comet/${name}`, import.meta.url));
const payments: Payment[] = await read("payments.json").json();
const { incident, debts } = toIncident(await read("entitlements.csv").text(), payments);
const table = toTable(incident, debts);

test("the committed files are what the two sources give", async () => {
  expect(toCsv(debts)).toBe(await read("debts.csv").text());
  expect(toJson(table)).toBe(await read("table.json").text());
  expect(parseDebts(toCsv(debts))).toEqual(debts);
  expect(problems(table, debts)).toEqual([]);
});

test("every payment on the ledger is matched to someone who was owed it", () => {
  const imported = new Set(debts.map((d) => `${d.asset} ${d.payTo}`));
  expect([...received(payments).keys()].filter((key) => !imported.has(key))).toEqual([]);
  expect(table.assets.map((a) => payments.filter((p) => p.asset === a.asset).length)).toEqual([
    506, 441,
  ]);
});

test("everyone got what the published plan says, to within 0.01", () => {
  for (const { rows } of table.assets) {
    expect(rows.filter((row) => row.catchUp >= 100_000n)).toEqual([]);
  }
});

test("money taken back was never a payment", () => {
  const PAYER = "GCGWLP2YIOBV2RISNXBAXPD4E7QNQB2IOEHUFWICAQA2RLBTIKTUJXXD";
  const operation = (id: string, to: string) => ({
    id,
    type: "create_claimable_balance",
    created_at: "2026-10-23T18:00:00Z",
    source_account: PAYER,
    asset: "BLND:ISSUER",
    amount: "5.0000000",
    claimants: [{ destination: PAYER }, { destination: to }],
  });
  const found = toPayments(
    PAYER,
    [operation("1", "ANA"), operation("2", "BEN"), operation("3", "CAM")],
    new Set(["BLND:ISSUER ANA 5.0000000"]),
    new Set(["3"]),
  );
  expect(found.map((p) => p.sent)).toEqual(["waiting to be claimed", "claimed", "taken back"]);
  expect([...received(found).keys()]).toEqual(["BLND:ISSUER ANA", "BLND:ISSUER BEN"]);
});

test("the payout rule and the separate calculator agree on every Comet row", async () => {
  const file = JSON.parse(await read("table.json").text());
  for (const { asset, rows } of parseTable(await read("table.json").text()).assets) {
    const { table: totals } = buildTable(rows);
    const left = rows.reduce((sum, row) => sum + row.owed - row.prior, 0n);
    for (const more of [1n, 1_000_000n, left / 3n, left - 1n, left]) {
      const mine = rows.map((row) => due(totals, row, more));
      expect(mine).toEqual(shares(file, asset, more));
      const sum = mine.reduce((a, b) => a + b, 0n);
      expect(sum <= more && more - sum <= BigInt(rows.length) * 2n).toBe(true);
      if (more === left) expect(sum).toBe(left);
    }
  }
});

test("if uncollected balances were taken back, the rule would bring those people level first", async () => {
  const { table, assets } = ifTakenBack(await read("entitlements.csv").text(), payments);
  expect(assets.map(({ missed, others }) => [missed.people, others.people])).toEqual([
    [89, 481],
    [17, 471],
  ]);
  const file = JSON.parse(toJson(table));
  for (const [i, { catchUp, deposit, missed, others, shares: mine }] of assets.entries()) {
    expect(mine).toEqual(shares(file, table.assets[i]?.asset ?? "", deposit));
    expect(catchUp < deposit && missed.withRule > catchUp).toBe(true);
    expect(missed.without < catchUp / 10n && others.without > others.withRule).toBe(true);
  }
});

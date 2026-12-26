import { expect, test } from "bun:test";
import { type Debt, fromUnits, parseDebts, toTable } from "../../src/lib/debts";
import { parseTable, toJson } from "../../src/lib/file";
import { type Payment, readPayouts } from "../../src/lib/payouts";
import { notes, settle, shareOf } from "../../src/lib/settle";

const comet = (name: string) =>
  Bun.file(new URL(`../../data/comet/${name}`, import.meta.url)).text();

test("the list of debts and the ledger are enough to rebuild the Comet table", async () => {
  const lines = (await comet("debts.csv")).trim().split("\n");
  const owed = parseDebts(lines.map((line) => line.split(",").slice(0, 4).join(",")).join("\n"));
  expect(owed.every(({ paid }) => paid === 0n)).toBe(true);
  const payments: Payment[] = JSON.parse(await comet("payments.json"));
  const debts = settle(owed, payments);
  expect(notes(debts, payments)).toEqual([]);

  const published = parseTable(await comet("table.json"));
  const roundOne = Object.fromEntries(
    published.assets.map(({ asset }) => {
      const { paid, of } = shareOf(debts.filter((debt) => debt.asset === asset));
      return [asset, { paid: `${paid}`, of: `${of}` }];
    }),
  );
  const rebuilt = toTable({ ...published, roundOne }, debts);
  expect(rebuilt.assets.map(({ rows }) => rows)).toEqual(published.assets.map(({ rows }) => rows));
});

const debt = (claimant: string, owed: bigint, paid = 0n): Debt => ({
  asset: "MOCK:G",
  claimant,
  payTo: claimant,
  owed,
  paid,
});
const payment = (to: string, amount: string): Payment => ({
  id: to,
  asset: "MOCK:G",
  to,
  amount,
  sent: "directly",
});

test("a person has to judge what does not fit one earlier round", () => {
  const unit = 10_000_000n;
  const settled = (owed: Debt[], paid: Payment[]) => notes(settle(owed, paid), paid).join("\n");
  const four = ["ANA", "BEN", "CAM", "DEE"].map((name) => debt(name, 100n * unit));
  expect(settled(four, [])).toContain("paid nobody on the list");
  expect(settled(four, [payment("ANA", "40"), payment("EVE", "5")])).toContain("such as EVE");
  expect(settled(four, [payment("ANA", "140")])).toContain("1 person got more than they were owed");
  const uneven = [payment("ANA", "90"), payment("BEN", "40"), payment("CAM", "40")];
  expect(settled(four, uneven)).toContain("only 1 of the 3 people who were paid reached 90%");
});

test("two people behind one address share what it was paid by what each is owed", () => {
  const two = [
    { ...debt("ANA", 30n), payTo: "SHARED" },
    { ...debt("BEN", 10n), payTo: "SHARED" },
  ];
  expect(settle(two, [payment("SHARED", "0.0000020")]).map(({ paid }) => paid)).toEqual([15n, 5n]);
});

test("the shares of one payment add up to it, and nobody's is more than they are owed", () => {
  const split = (owed: bigint[], paid: bigint) => {
    const people = owed.map((amount, i) => ({ ...debt(`P${i}`, amount), payTo: "SHARED" }));
    return settle(people, [payment("SHARED", fromUnits(paid))]).map((one) => one.paid);
  };
  expect(split([10n, 10n, 10n], 20n)).toEqual([6n, 7n, 7n]);
  for (const owed of [
    [1n, 1n, 1n],
    [44n, 67_198_336_486n],
    [0n, 7n, 0n, 3n, 1n],
  ]) {
    const total = owed.reduce((a, b) => a + b, 0n);
    for (const paid of [0n, 1n, 2n, total / 2n, total - 1n, total]) {
      const parts = split(owed, paid);
      expect(parts.reduce((a, b) => a + b, 0n)).toBe(paid);
      expect(parts.every((part, i) => part <= (owed[i] ?? 0n))).toBe(true);
    }
  }
});

test("days and payers are checked before anything is read", async () => {
  const day = "2026-10-23";
  const read = (payer: string, from: string, to: string) =>
    readPayouts({ payers: [payer], from, to }, "public");
  await expect(read("G", "23.10.2026", day)).rejects.toThrow("is not a day");
  await expect(read("G", day, "2026-10-22")).rejects.toThrow("after the last day");
  await expect(read("GABC", day, day)).rejects.toThrow("not a Stellar address");
});

test("nobody can be in a table twice", () => {
  const about = { name: "", network: "testnet" as const, sources: [], excluded: [] };
  const twice = [debt("ANA", 1n), debt("ANA", 2n)];
  const roundOne = { "MOCK:G": { paid: "0", of: "1" } };
  expect(() => toTable({ ...about, roundOne }, twice)).toThrow("listed twice");
  expect(() =>
    toTable({ ...about, roundOne: { "MOCK:G": { paid: "2", of: "1" } } }, [debt("ANA", 1n)]),
  ).toThrow("between 0 and 1");
  expect(toJson(toTable({ ...about, roundOne }, [debt("ANA", 1n)]))).toContain('"owed": "1"');
});

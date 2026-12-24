import { expect, test } from "bun:test";
import { StrKey } from "@stellar/stellar-sdk";
import { leftOut, problems } from "../../src/lib/check";
import { fromUnits, type Incident, parseDebts, toTable, toUnits } from "../../src/lib/debts";
import { parseTable, type TableFile, toJson } from "../../src/lib/file";
import { due } from "../../src/lib/rule";
import { buildTable, type Row } from "../../src/lib/table";
import { shares } from "../../src/reference/calculator";

const account = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const ISSUER = account(200);
const ASSET = `MOCK:${ISSUER}`;
const [ANA, BEN, CAM, DEE] = [account(1), account(2), account(3), account(4)];

const incident: Incident = {
  name: "Example",
  network: "testnet",
  sources: [],
  excluded: [{ asset: ASSET, claimant: DEE, reason: "Asked to be left out" }],
  roundOne: { [ASSET]: { paid: "40", of: "100" } },
};
const debts = parseDebts(`asset,claimant,pay_to,owed,paid
${ASSET},${ANA},,100,40
${ASSET},${BEN},${CAM},100,0
${ASSET},${CAM},,50.5,20.2
${ASSET},${DEE},,10,0
`);
const good = toTable(incident, debts);
const sharing = (paid: string) => ({ ...incident, roundOne: { [ASSET]: { paid, of: "100" } } });

/** The good table with one edit to its rows. */
function edited(edit: (rows: Row[]) => void): TableFile {
  const file = structuredClone(good);
  edit(file.assets[0]?.rows as Row[]);
  return file;
}
const first = (rows: Row[]) => rows[0] as Row;

test("people left out are listed with what they are owed, or as unknown", () => {
  const [known] = leftOut(good, debts);
  expect(known).toMatchObject({ code: "MOCK", claimant: DEE, unpaid: toUnits("10") });
  const [unknown] = leftOut(good, []);
  expect(unknown).toMatchObject({ claimant: DEE, unpaid: undefined });
});

test("a table built from its source has no problems and survives a round trip", () => {
  expect(problems(good, debts)).toEqual([]);
  expect(parseTable(toJson(good))).toEqual(good);
  expect(good.assets[0]?.rows.map((r) => fromUnits(r.catchUp))).toEqual(["0", "40", "0"]);
});

test("the checker finds what the contract cannot see", () => {
  const phantom = { claimant: account(9), payTo: account(9), owed: 9n, prior: 0n, catchUp: 3n };
  const cases: [string, (rows: Row[]) => void][] = [
    ["in the table twice", (rows) => rows.push(first(rows))],
    ["not in the source", (rows) => rows.push(phantom)],
    ["missing, with no reason", (rows) => rows.shift()],
    ["owed a different amount", (rows) => (first(rows).owed += 1n)],
    ["already paid a different amount", (rows) => (first(rows).prior -= 1n)],
    ["wrong catch-up", (rows) => (first(rows).catchUp = 5n)],
    ["different address", (rows) => (first(rows).payTo = BEN)],
    ["destroys the tokens", (rows) => (first(rows).payTo = ISSUER)],
  ];
  for (const [problem, edit] of cases) {
    expect(problems(edited(edit), debts).join("\n")).toContain(problem);
  }
});

test("a round-one share that the source does not support is found", () => {
  const claiming = (paid: string) => problems(toTable(sharing(paid), debts), debts).join("\n");
  // Every row agrees with the false share, so nothing else would notice that Ben lost his catch-up.
  expect(claiming("0")).toContain("2 people were paid more than the 0% that round one is said to");
  expect(claiming("39.9")).toContain("paid more than the 39.9%");
  expect(claiming("40.1")).toContain("nobody was paid the 40.1%");
  expect(claiming("40")).toBe("");
});

test("someone left out does not decide what round one reached", () => {
  const settled = debts.map((d) => (d.claimant === DEE ? { ...d, paid: d.owed } : d));
  expect(problems(toTable(incident, settled), settled)).toEqual([]);
});

test("a missing or repeated asset is found", () => {
  expect(problems({ ...good, assets: [] }, debts)).toEqual([
    `${ASSET} is in the source but not in the table`,
  ]);
  const twice = { ...good, assets: [...good.assets, ...good.assets] };
  expect(problems(twice, debts)).toContain("An asset is in the table twice");
});

test("a damaged table file is refused", () => {
  const damaged = (from: string, to: string) => () => parseTable(toJson(good).replace(from, to));
  expect(damaged('"1000000000"', '"9223372036854775808"')).toThrow("can hold");
  expect(damaged('"1000000000"', "1000000000")).toThrow("in quotes");
  const silent = { ...JSON.parse(toJson(good)), excluded: [{ asset: ASSET, claimant: ANA }] };
  expect(() => parseTable(JSON.stringify(silent))).toThrow("without a reason");
  for (const trick of ["\u001b[2J", "\u202e"])
    expect(() => parseTable(JSON.stringify({ ...JSON.parse(toJson(good)), name: trick }))).toThrow(
      "hidden characters",
    );
});

test("unusable records are refused with the line number", () => {
  const line = (text: string) => () => parseDebts(`asset,claimant,pay_to,owed,paid\n${text}`);
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.alloc(40, 1));
  expect(line(`${ASSET},${muxed},,1,0`)).toThrow("Line 2: M");
  expect(line(`${ASSET},nobody,,1,0`)).toThrow("not a Stellar address");
  expect(line(`MOCK,${ANA},,1,0`)).toThrow("not an asset");
  expect(line(`${ASSET},${ANA},,1.12345678,0`)).toThrow("seven decimals");
  expect(line(`${ASSET},${ANA},,-1,0`)).toThrow("not an amount");
  expect(line(`${ASSET},${ANA},,1`)).toThrow("expected 5 columns");
  expect(() => parseDebts("who,what")).toThrow("first line");
});

test("amounts keep every digit", () => {
  for (const text of ["0", "1", "0.0000001", "922337203685.4775807", "12.5"]) {
    expect(fromUnits(toUnits(text))).toBe(text);
  }
});

test("the separate calculator agrees at every amount of new money", () => {
  const { rows } = good.assets[0] as { rows: Row[] };
  const { table } = buildTable(rows);
  const published = JSON.parse(toJson(good));
  for (let i = 0n; i <= 1000n; i++) {
    const money = (table.owed * i) / 1000n;
    expect(shares(published, ASSET, money)).toEqual(rows.map((row) => due(table, row, money)));
  }
});

test("the separate calculator shares no code with the product", async () => {
  const source = await Bun.file(
    new URL("../../src/reference/calculator.ts", import.meta.url),
  ).text();
  expect(new Bun.Transpiler({ loader: "ts" }).scanImports(source)).toEqual([]);
});

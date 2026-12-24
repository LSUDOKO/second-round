import { expect, test } from "bun:test";
import type { Account } from "../../src/lib/receive";
import { assess, warnings } from "../../src/lib/safety";

const A = "MOCK:GISSUER";
const B = "OTHER:GISSUER";
const row = (payTo: string, owed = 1_000_000_000n) => ({
  claimant: payTo,
  payTo,
  owed,
  prior: 0n,
  catchUp: 0n,
});
const holds = (...codes: string[]): Account => ({
  balances: codes.map((asset_code) => ({ asset_code, asset_issuer: "GISSUER", balance: "0" })),
});
const issuer = { asset: A, mustApprove: false, canFreeze: false, canTakeBack: false };

test("a person who misses several things is only helped with each once", () => {
  const assets = [
    { asset: A, roundOne: { paid: 0n, of: 1n }, rows: [row("GNEW"), row("GNEW"), row("GOLD")] },
    { asset: B, roundOne: { paid: 0n, of: 1n }, rows: [row("GNEW"), row("GOLD"), row("CPOOL")] },
  ];
  const payees = new Map([["GOLD", holds("MOCK")]]);
  const safety = assess({ assets }, { payees, issuers: [] });
  expect(safety.payments).toBe(6);
  expect(safety.blocked).toHaveLength(4);
  // One account, and trustlines for GNEW in both tokens and for GOLD in one: 1 + 3 * 0.5 XLM.
  expect(safety.help).toMatchObject({ accounts: 1, trustlines: 3, xlm: 25_000_000n });
});

test("the budget cannot help someone who is frozen, and tiny debts are pointed out", () => {
  const frozen = holds("MOCK");
  for (const line of frozen.balances) line.is_authorized = false;
  const rows = [row("GICE"), row("GDUST", 99_999n)];
  const assets = [{ asset: A, roundOne: { paid: 0n, of: 1n }, rows }];
  const payees = new Map([
    ["GICE", frozen],
    ["GDUST", holds()],
  ]);
  const safety = assess({ assets }, { payees, issuers: [] });
  expect(safety.help).toMatchObject({ accounts: 0, trustlines: 1, tiny: 1 });
  expect(warnings(safety).join("\n")).toContain("1 payment would be refused");
  expect(warnings(safety).join("\n")).toContain("frozen");
});

test("what an issuer can do is said once for each power", () => {
  const none = assess({ assets: [] }, { payees: new Map(), issuers: [issuer] });
  expect(warnings(none)).toEqual([]);
  const all = { ...issuer, mustApprove: true, canFreeze: true, canTakeBack: true };
  const found = warnings(assess({ assets: [] }, { payees: new Map(), issuers: [all] }));
  expect(found).toHaveLength(3);
  expect(found[0]).toContain("take tokens back");
});

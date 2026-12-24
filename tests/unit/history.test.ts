import { afterAll, expect, spyOn, test } from "bun:test";
import { readTransfers } from "../../src/lib/history";

const fetching = spyOn(globalThis, "fetch");
afterAll(() => fetching.mockRestore());

/** Two batches of a delivery. Horizon shows all of a batch to each person in it. */
const batches = [
  ["GA", "GB", "GC"],
  ["GD", "GE", "GF"],
];
const people = batches.flat();
const operation = (id: string, changes: object[], ok = true) => ({
  id,
  paging_token: id,
  transaction_hash: `tx${id}`,
  transaction_successful: ok,
  created_at: `2026-0${id}`,
  asset_balance_changes: changes,
});
const pay = (to: string) => ({
  type: "transfer",
  from: "POOL",
  to,
  amount: "1.0000000",
  asset_code: "MOCK",
  asset_issuer: "G",
});

test("one person's history answers for everyone who was paid with them", async () => {
  const asked: string[] = [];
  fetching.mockImplementation((async (url: string) => {
    const account = /accounts\/(\w+)/.exec(url)?.[1] ?? "";
    asked.push(account);
    if (account === "LEAD") return new Response("", { status: 404 });
    const records = batches.flatMap((batch, i) =>
      batch.includes(account)
        ? [operation(`${i + 1}`, batch.map(pay)), operation(`${i + 5}`, [pay(account)], false)]
        : [],
    );
    return Response.json({ _embedded: { records } });
  }) as unknown as typeof fetch);

  const totals = new Map([...people, "CPOOL"].map((who) => [who, 10_000_000n]));
  const found = await readTransfers("POOL", "LEAD", [{ asset: "MOCK:G", totals }]);
  // Every person once, although several of them were asked, and no failed payment.
  expect(found.map(({ to }) => to).sort()).toEqual(people);
  expect(new Set(asked).size).toBe(asked.length);
  expect(asked).not.toContain("CPOOL");
});

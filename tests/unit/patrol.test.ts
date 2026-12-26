import { expect, spyOn, test } from "bun:test";
import { UserError } from "../../src/lib/errors";
import { TableError } from "../../src/lib/file";
import { patrol, type Storage, type Visit, watch } from "../../worker/patrol";

function memory() {
  const kept = new Map<string, unknown>();
  const alarms: number[] = [];
  const storage: Storage = {
    get: async <T>(key: string) => kept.get(key) as T | undefined,
    put: async (key, value) => void kept.set(key, value),
    setAlarm: async (time) => void alarms.push(time - Date.now()),
  };
  const names = () => (kept.get("watched") as { contract: string }[]).map((one) => one.contract);
  return { storage, alarms, names };
}
const one = (contract: string) => ({ contract, hash: contract });

test("repayments take turns, and neither sharing again nor having more to pay jumps the queue", async () => {
  const { storage, alarms, names } = memory();
  await watch(storage, one("A"));
  await watch(storage, one("B"));
  await watch(storage, one("A"));
  expect(names()).toEqual(["B", "A"]);

  const visits: string[] = [];
  const saying = (answer: Awaited<ReturnType<Visit>>): Visit => {
    return async ({ contract }) => {
      visits.push(contract);
      return answer;
    };
  };
  await patrol(storage, saying("paid"));
  expect(alarms.at(-1)).toBeLessThan(2000);
  await patrol(storage, saying("quiet"));
  expect(alarms.at(-1)).toBeGreaterThan(10_000);
  await patrol(storage, saying("over"));
  expect([visits, names()]).toEqual([["B", "A", "B"], ["A"]]);
});

test("a failed visit is tried again, and a repayment with the wrong table or code is dropped", async () => {
  const { storage, names } = memory();
  const logged = spyOn(console, "error").mockImplementation(() => {});
  await watch(storage, one("A"));
  await patrol(storage, () => Promise.reject(new UserError("NetworkBusy")));
  await patrol(storage, () => Promise.reject(new Error("something new")));
  expect(names()).toEqual(["A"]);
  await patrol(storage, () => Promise.reject(new TableError("Not our code")));
  expect(names()).toEqual([]);
  await patrol(storage, () => Promise.reject(new Error("never called")));
  expect(logged).toHaveBeenCalledTimes(1);
  logged.mockRestore();
});

test("a table shared during a visit is not lost", async () => {
  const { storage } = memory();
  await watch(storage, one("A"));
  await patrol(storage, async () => {
    await watch(storage, one("NEW"));
    await watch(storage, { contract: "A", hash: "a newer table" });
    return "quiet";
  });
  expect(await storage.get<object[]>("watched")).toMatchObject([
    one("NEW"),
    { contract: "A", hash: "a newer table" },
  ]);
});

test("the 21st repayment takes the place of the one shared first, not of one visited lately", async () => {
  const { storage, names } = memory();
  const quiet: Visit = async () => "quiet";
  const shared = Array.from({ length: 21 }, (_, i) => `R${i + 1}`);
  for (const name of shared.slice(0, 20)) await watch(storage, one(name));
  for (let visits = 0; visits < 5; visits++) await patrol(storage, quiet);
  await watch(storage, one("R1"));
  await watch(storage, one("R21"));
  expect(names().toSorted()).toEqual(shared.slice(1).toSorted());
  expect(names().slice(0, 2)).toEqual(["R21", "R15"]);

  // R2 is now the oldest. If it loses its place while it is visited, it does not come back.
  while (names()[0] !== "R2") await patrol(storage, quiet);
  await patrol(storage, async () => {
    await watch(storage, one("R22"));
    return "quiet";
  });
  expect(names()).toHaveLength(20);
  expect(names()).not.toContain("R2");
});

test("repayments from before the order of sharing was kept make room first", async () => {
  const { storage, names } = memory();
  const old = Array.from({ length: 20 }, (_, i) => one(`OLD${i + 1}`));
  await storage.put("watched", old);
  await watch(storage, one("A"));
  await patrol(storage, async () => "quiet");
  await watch(storage, one("B"));
  expect(names()).toEqual(["B", ...old.slice(0, 18).map(({ contract }) => contract), "A"]);
});

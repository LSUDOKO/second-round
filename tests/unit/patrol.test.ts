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
  expect(await storage.get<object[]>("watched")).toEqual([
    one("NEW"),
    { contract: "A", hash: "a newer table" },
  ]);
});

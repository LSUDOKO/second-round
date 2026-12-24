import { explain, UserError } from "../src/lib/errors";
import { TableError } from "../src/lib/file";

/** How many repayments the service looks after. A new one takes the place of the oldest. */
const MOST = 20;
const MINUTE = 60_000;

export type Storage = {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  setAlarm(time: number): Promise<void>;
};
type Watched = { contract: string; hash: string };

/** Tries to pay everyone who is waiting. Says "over" when there will never be more to do. */
export type Visit = (one: Watched) => Promise<"paid" | "quiet" | "over">;

/** Looks after a repayment from now on, starting with it. */
export async function watch(storage: Storage, one: Watched): Promise<void> {
  const list = (await storage.get<Watched[]>("watched")) ?? [];
  const others = list.filter(({ contract }) => contract !== one.contract);
  await storage.put("watched", [one, ...others].slice(0, MOST));
  await storage.setAlarm(Date.now());
}

/**
 * Visits the next repayment, one each minute, or at once while there are people left to pay. The
 * contract knows who was paid, so a visit that was cut short is simply made again.
 */
export async function patrol(storage: Storage, visit: Visit): Promise<void> {
  const [next] = (await storage.get<Watched[]>("watched")) ?? [];
  if (!next) return;
  const outcome = await visit(next).catch((thrown: unknown): Awaited<ReturnType<Visit>> => {
    const error = explain(thrown);
    // Another table or other code does not get better by itself. Anything else may, next time.
    if (error instanceof TableError) return "over";
    if (!(error instanceof UserError)) console.error(error);
    return "quiet";
  });
  // Read again, because someone may have shared a table during the visit.
  const list = (await storage.get<Watched[]>("watched")) ?? [];
  const others = list.filter(({ contract }) => contract !== next.contract);
  const rest = { over: others, quiet: [...others, next], paid: [next, ...others] }[outcome];
  await storage.put("watched", rest);
  if (rest.length) await storage.setAlarm(Date.now() + (outcome === "paid" ? 1000 : MINUTE));
}

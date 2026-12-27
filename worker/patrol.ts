import { explain, UserError } from "../src/lib/errors";
import { TableError } from "../src/lib/file";

/** How many repayments the service looks after. A new one takes the place of the one shared first. */
const MOST = 20;
/** Twenty repayments are all visited within five minutes. */
const PAUSE = 15_000;

export type Storage = {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  setAlarm(time: number): Promise<void>;
};
/** The list is in the order of visits. A higher `shared` was shared later. Old entries have none. */
export type Watched = { contract: string; hash: string; shared?: number };

/** Tries to pay everyone who is waiting. Says "over" when there will never be more to do. */
export type Visit = (one: Watched) => Promise<"paid" | "quiet" | "over">;

/** Looks after a repayment from now on, starting with it. Sharing it again does not jump the queue. */
export async function watch(storage: Storage, one: Watched): Promise<void> {
  const list = (await storage.get<Watched[]>("watched")) ?? [];
  const known = list.findIndex(({ contract }) => contract === one.contract);
  if (known < 0) {
    const newest = list.toSorted((a, b) => (b.shared ?? 0) - (a.shared ?? 0));
    const kept = newest.slice(0, MOST - 1);
    const shared = (newest[0]?.shared ?? 0) + 1;
    await storage.put("watched", [{ ...one, shared }, ...list.filter((old) => kept.includes(old))]);
  } else {
    await storage.put("watched", list.with(known, { ...one, shared: list[known]?.shared }));
  }
  await storage.setAlarm(Date.now());
}

/**
 * Visits the next repayment and puts it at the back, so that a busy one cannot hold up the others.
 * The contract knows who was paid, so a visit that was cut short is simply made again.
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
  // It is missing if newer ones took its place during the visit.
  const latest = list.find(({ contract }) => contract === next.contract);
  const rest = outcome === "over" || !latest ? others : [...others, latest];
  await storage.put("watched", rest);
  if (rest.length) await storage.setAlarm(Date.now() + (outcome === "paid" ? 1000 : PAUSE));
}

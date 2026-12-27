import { afterEach, expect, spyOn, test } from "bun:test";
import { Keypair } from "@stellar/stellar-sdk";
import type { TableFile } from "../../src/lib/file";
import type { Waiting } from "../../src/lib/state";
import {
  alertObjections,
  alertWaiting,
  botName,
  hear,
  remind,
  secretOf,
  wanted,
} from "../../worker/alerts";
import type { Storage } from "../../worker/patrol";

const DAY = 86_400_000;
const ANA = Keypair.random().publicKey();
const BEN = Keypair.random().publicKey();
const settings = { TELEGRAM_TOKEN: "123:made-up", TELEGRAM_API: "https://telegram.test" };
const none = async () => [];

const fetching = spyOn(globalThis, "fetch");
const logged = spyOn(console, "error").mockImplementation(() => {});
afterEach(() => {
  fetching.mockReset();
  logged.mockClear();
});

function memory(): Storage {
  const kept = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => structuredClone(kept.get(key)) as T | undefined,
    put: async (key, value) => void kept.set(key, structuredClone(value)),
    setAlarm: async () => {},
  };
}
/** A Telegram that answers every message with this status, and the texts it was sent. */
function telegram(status = 200) {
  const sent: { chat_id: number; text: string }[] = [];
  fetching.mockImplementation((async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ result: true }, { status });
  }) as never);
  return sent;
}
const table = {
  title: "WIN A PRIZE at evil.example",
  assets: [{ asset: "USDC:G", rows: [{ payTo: ANA }] }],
} as unknown as TableFile;
const stuck = (due: bigint, block?: Waiting["block"]) =>
  [{ waiting: [{ payTo: ANA, due, block }] }] as unknown as { waiting: Waiting[] }[];

test("someone is told once for each new amount, and only if they have to act", async () => {
  const [storage, sent] = [memory(), telegram()];
  await hear(storage, 7, `/start ${ANA}`, none);
  expect([await wanted(storage, table), await wanted(memory(), table)]).toEqual([true, false]);
  await alertWaiting(storage, settings, "CONTRACT", table, stuck(50_000_000n));
  expect(sent).toEqual([]);
  for (const due of [50_000_000n, 50_000_000n, 40_000_000n, 70_000_000n]) {
    await alertWaiting(storage, settings, "CONTRACT", table, stuck(due, "no trustline"));
  }
  expect(sent.map(({ chat_id, text }) => [chat_id, text.split(" ")[0]])).toEqual([
    [7, "5"],
    [7, "7"],
  ]);
  expect(sent[0]?.text).toContain("This is test money");
  expect(sent[0]?.text).toContain("/claim/?contract=CONTRACT");
  // What a stranger wrote in a table never reaches a person.
  expect(sent[0]?.text).not.toContain("PRIZE");
});

test("a stranger with many tables cannot flood a person, nor silence a reminder", async () => {
  const [storage, sent] = [memory(), telegram()];
  await hear(storage, 7, ANA, none);
  for (const contract of ["A", "B", "C", "D", "E"]) {
    await alertWaiting(storage, settings, contract, table, stuck(10n, "no account"));
  }
  expect(sent.length).toBe(3);
  const takeBackFrom = new Date(Date.now() + 5 * DAY);
  await remind(storage, settings, async () => [
    { id: "1", asset: "USDC:G", to: ANA, amount: 10n, takeBackFrom },
  ]);
  expect(sent.length).toBe(4);
});

test("two rows are told as one sum, and money that waits again after a payment is new", async () => {
  const [storage, sent] = [memory(), telegram()];
  await hear(storage, 7, ANA, none);
  const [row] = stuck(30_000_000n, "no trustline")[0]?.waiting ?? [];
  const twice = [{ waiting: [row, { ...row, due: 20_000_000n }] }] as { waiting: Waiting[] }[];
  const visit = (pools: { waiting: Waiting[] }[]) =>
    alertWaiting(storage, settings, "A", table, pools);
  await visit(twice);
  await visit(twice);
  await visit([{ waiting: [] }]);
  await visit(stuck(10_000_000n, "full"));
  expect(sent.map(({ text }) => text.split(" ")[0])).toEqual(["5", "1"]);
});

test("a chat with two addresses gets three a day in all, and a silent Telegram is asked once", async () => {
  const [storage, sent] = [memory(), telegram()];
  await hear(storage, 7, ANA, none);
  await hear(storage, 7, BEN, none);
  const both = {
    ...table,
    assets: [{ asset: "native:G", rows: [{ payTo: ANA }, { payTo: BEN }] }],
  } as unknown as TableFile;
  const waiting = [ANA, BEN].map((payTo) => ({ payTo, due: 10n, block: "no account" }));
  const pools = [{ waiting }] as unknown as { waiting: Waiting[] }[];
  fetching.mockRejectedValue(new Error("timed out"));
  await alertWaiting(storage, settings, "Z", both, pools);
  expect(fetching).toHaveBeenCalledTimes(1);
  sent.length = 0;
  const answering = telegram();
  for (const contract of ["A", "B", "C"]) {
    await alertWaiting(storage, settings, contract, both, pools);
  }
  expect(answering.length).toBe(2); // The one that failed counts.
  // A token that calls itself native is not XLM.
  expect(answering[0]?.text).toContain("a token called native, made by");
});

test("people who got enough today do not use up a visit for the others", async () => {
  const [storage, sent] = [memory(), telegram()];
  for (let chat = 1; chat <= 12; chat++) await hear(storage, chat, ANA, none);
  // Ten in each visit, so everyone has had their three after six.
  for (const contract of ["A", "A", "B", "B", "C", "C"]) {
    await alertWaiting(storage, settings, contract, table, stuck(10n, "no account"));
  }
  expect(sent.length).toBe(36);
  await hear(storage, 13, ANA, none);
  await alertWaiting(storage, settings, "D", table, stuck(10n, "no account"));
  expect(sent.slice(36).map(({ chat_id }) => chat_id)).toEqual([13]);
});

test("a lead hears of objections once for each new number, and nobody else does", async () => {
  const [storage, sent] = [memory(), telegram()];
  await hear(storage, 7, ANA, none);
  await hear(storage, 8, BEN, none);
  const locksAt = new Date("2027-01-02T10:00:00Z");
  let asked = 0;
  const visit = (lead: string, open: number) =>
    alertObjections(storage, settings, "CCONTRACTADDRESS", lead, locksAt, async () => {
      asked++;
      return open;
    });
  await visit(Keypair.random().publicKey(), 2);
  expect([asked, sent.length]).toEqual([0, 0]); // Nobody asked, so the network is not read.
  await visit(ANA, 0);
  await visit(ANA, 1);
  await visit(ANA, 1);
  await visit(ANA, 3);
  await visit(ANA, 2); // One was answered. That is not news.
  expect(sent.map(({ chat_id, text }) => [chat_id, text.split(" to the table")[0]])).toEqual([
    [7, "1 person objects"],
    [7, "3 people object"],
  ]);
  expect(sent[0]?.text).toContain("It locks on 2027-01-02 at 10:00 UTC.");
  expect(sent[0]?.text).toContain("/check/?do=object&contract=CCONTRACTADDRESS");
});

test("a failed message is tried again, and a person who blocked the bot is forgotten", async () => {
  const storage = memory();
  await hear(storage, 7, ANA, none);
  const failed = telegram(500);
  await alertWaiting(storage, settings, "A", table, stuck(10n, "frozen"));
  await alertWaiting(storage, settings, "A", table, stuck(10n, "frozen"));
  expect(failed.length).toBe(2);
  fetching.mockRejectedValue(new Error(`refused ${settings.TELEGRAM_TOKEN}`));
  await alertWaiting(storage, settings, "A", table, stuck(10n, "frozen"));
  expect(JSON.stringify(logged.mock.calls)).not.toContain("made-up");
  telegram(403);
  await remind(storage, settings, async () => [
    { id: "1", asset: "USDC:G", to: ANA, amount: 1n, takeBackFrom: new Date(Date.now() + DAY / 2) },
  ]);
  expect(await wanted(storage, table)).toBe(false);
});

test("the Comet payout: an answer at once, then one reminder 30, 7 and 1 days before", async () => {
  const [storage, sent] = [memory(), telegram()];
  let left = 118;
  const unclaimed = async () =>
    [ANA, BEN].map((to) => ({
      id: `for ${to}`,
      asset: "BLND:G",
      to,
      amount: 25_000_000n,
      takeBackFrom: new Date(Date.now() + left * DAY),
    }));
  const answer = await hear(storage, 7, `/start ${ANA}`, unclaimed);
  expect(answer).toContain("2.5 BLND from the Comet payout is waiting");
  expect(answer).toContain("The payer may take it back from");
  const told: number[] = [];
  // Once an hour, like the timer, and the balance ends at some hour of the day.
  for (left = 31.2; left > -1; left -= 1 / 24) {
    const before = sent.length;
    await remind(storage, settings, unclaimed);
    if (sent.length > before) told.push(Math.round(left * 10) / 10);
  }
  expect(told).toEqual([30, 7, 1]);
});

test("nothing but an address is kept, and /stop forgets it", async () => {
  const storage = memory();
  const secret = Keypair.random().secret();
  const kept = async () => JSON.stringify((await storage.get("alerts")) ?? []);
  expect(await hear(storage, 7, "/start", none)).toContain("Send me your address");
  expect(await hear(storage, 7, secret, none)).toContain("That is a secret key");
  expect(await hear(storage, 7, "hello", none)).toContain("not a Stellar address");
  expect(await kept()).toBe("[]");
  const down = () => Promise.reject(new Error("down"));
  expect(await hear(storage, 7, ANA.toLowerCase(), down)).toContain("did not answer");
  expect(await kept()).toContain(ANA);
  for (let i = 0; i < 4; i++) await hear(storage, 7, Keypair.random().publicKey(), none);
  expect(await hear(storage, 7, BEN, none)).toContain("I can watch 5 addresses");
  await hear(storage, 8, BEN, none);
  await hear(storage, 7, "/stop", none);
  expect(await kept()).not.toContain(ANA);
  expect(await kept()).toContain(BEN);
});

test("the bot sets itself up once for each token, and is off without one", async () => {
  const storage = memory();
  expect(await botName(storage, {})).toBeUndefined();
  fetching.mockResolvedValue(new Response("{}", { status: 401 }));
  expect(await botName(storage, settings)).toBeUndefined();
  fetching.mockReset();
  fetching
    .mockResolvedValueOnce(Response.json({ result: { username: "a_bot" } }))
    .mockResolvedValueOnce(Response.json({ result: true }));
  expect(await botName(storage, settings)).toBe("a_bot");
  expect(await botName(storage, settings)).toBe("a_bot");
  expect(fetching).toHaveBeenCalledTimes(2);
  const hook = JSON.parse(String(fetching.mock.calls[1]?.[1]?.body));
  expect(hook.secret_token).toBe(secretOf(settings.TELEGRAM_TOKEN));
  expect(hook.secret_token).not.toContain("made-up");
});

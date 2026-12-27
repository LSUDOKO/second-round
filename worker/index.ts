import { DurableObject } from "cloudflare:workers";
import { StrKey } from "@stellar/stellar-sdk";
import wasm from "../deployments/second_round.wasm";
import { readUnclaimed } from "../src/comet/unclaimed";
import { explain, UserError } from "../src/lib/errors";
import { hashOf, TableError } from "../src/lib/file";
import { submit } from "../src/lib/network";
import { readObjections } from "../src/lib/objections";
import { BATCH, checkRepayment, type Payer } from "../src/lib/repayment";
import { countArrived } from "../src/lib/returns";
import { readState, sendWaiting } from "../src/lib/state";
import {
  alertObjections,
  alertWaiting,
  botName,
  hear,
  remind,
  type Settings,
  secretOf,
  wanted,
} from "./alerts";
import { account, pay } from "./fees";
import { patrol, type Watched, watch } from "./patrol";
import { type Reading, readStanding, readStatus } from "./status";

type Env = Settings & {
  DESK: { getByName(name: string): Desk };
  ASSETS: { fetch(request: Request): Promise<Response> };
  LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
};
type Answer = { status: number; body: object | string };

/** The Comet table has 1,058 rows and is a quarter of this. */
const MAX_BYTES = 1_000_000;
/** Each call takes about five seconds, so this many wait for at most a minute. */
const MAX_WAITING = 10;
const BUSY = { status: 503, body: { error: "Many people are waiting. Try again in a minute." } };

/**
 * Keeps published tables, so that a link is enough to claim. Pays network fees, so that a person
 * with no XLM can. Sends money that is waiting, so that nobody has to press a button. It cannot
 * change a table: it is found by its hash, and whoever reads it
 * compares that hash with the contract's.
 */
export class Desk extends DurableObject<Env> {
  /** An account can only send one call at a time, so each waits for the one before. */
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  /** Stores a table only if a Second Round contract on testnet already names it. */
  async save(contract: string, text: string): Promise<Answer> {
    return answerTo(async () => {
      await checkRepayment(contract, text, new Uint8Array(wasm));
      const hash = hashOf(text).toHex();
      await this.ctx.storage.put(`table ${hash}`, text);
      await watch(this.ctx.storage, { contract, hash });
      return { hash };
    });
  }

  /** Pays people in the shared repayments when money arrives, or when they open a trustline. */
  async alarm(): Promise<void> {
    await patrol(this.ctx.storage, async ({ contract, hash }) => {
      const text = (await this.table(hash)) ?? "";
      const { config, table } = await checkRepayment(contract, text, new Uint8Array(wasm));
      if (config.cancelled) return "over";
      const locksAt = new Date(Number(config.locks_at) * 1000);
      if (locksAt > new Date()) {
        await this.alerts(() =>
          alertObjections(
            this.ctx.storage,
            this.env,
            contract,
            `${config.lead}`,
            locksAt,
            async () => {
              const { made } = await readObjections(contract);
              return made.filter((one) => one.current && !one.withdrawn && !one.answer).length;
            },
          ),
        );
        return "quiet";
      }
      const payer: Payer = (call) =>
        this.inTurn(async () => submit(await account(this.ctx.storage), [call]));
      const found = await countArrived(contract, table, payer);
      // One transaction for each asset, so that a visit stays short.
      const sent = await sendWaiting(contract, table, payer, BATCH);
      await this.alerts(async () => {
        if (!(await wanted(this.ctx.storage, table))) return;
        const pools = await readState(contract, table);
        await alertWaiting(this.ctx.storage, this.env, contract, table, pools);
      });
      return found.length + sent.length ? "paid" : "quiet";
    });
  }

  /** The repayments that were shared here, newest first. */
  async repayments(): Promise<string[]> {
    const list = (await this.ctx.storage.get<Watched[]>("watched")) ?? [];
    return list
      .toSorted((a, b) => (b.shared ?? 0) - (a.shared ?? 0))
      .map(({ contract }) => contract);
  }

  /** What each lead called theirs. Read from the shared tables, so it costs no call to the network. */
  async names(): Promise<Record<string, string>> {
    const list = (await this.ctx.storage.get<Watched[]>("watched")) ?? [];
    const named = await Promise.all(
      list.map(async ({ contract, hash }) => [contract, nameOf(await this.table(hash))] as const),
    );
    return Object.fromEntries(named.filter(([, name]) => name));
  }

  /** One reading from testnet serves everyone who asks within a minute. */
  private reading({ contract, hash }: Watched): Promise<Reading> {
    const kept = this.read.get(contract);
    if (kept && kept.until > Date.now()) return kept.reading;
    const reading = this.table(hash).then((text) =>
      readStatus(contract, text ?? "", new Uint8Array(wasm)),
    );
    this.read.set(contract, { reading, until: Date.now() + 60_000 });
    reading.catch(() => this.read.delete(contract));
    return reading;
  }
  private read = new Map<string, { reading: Promise<Reading>; until: number }>();

  /** What one of them holds and has paid. */
  async status(contract: string): Promise<Answer> {
    const list = (await this.ctx.storage.get<Watched[]>("watched")) ?? [];
    const found = list.find((one) => one.contract === contract);
    if (!found) return { status: 404, body: { error: "Nobody shared this repayment here." } };
    return answerTo(async () => (await this.reading(found)).status);
  }

  /** What the shared repayments hold for one address. */
  async standing(address: string): Promise<Answer> {
    const list = (await this.ctx.storage.get<Watched[]>("watched")) ?? [];
    return answerTo(async () => {
      // A table that does not name the address is not read from the network at all.
      const named = await Promise.all(
        list.map(async (one) => ((await this.table(one.hash))?.includes(address) ? [one] : [])),
      );
      const readings = await Promise.allSettled(named.flat().map((one) => this.reading(one)));
      return readStanding(
        readings.flatMap((one) => (one.status === "fulfilled" ? [one.value] : [])),
        address,
      );
    });
  }

  /** A failure here must not hold up a payment. */
  private async alerts(work: () => Promise<void>): Promise<void> {
    if (!this.env.TELEGRAM_TOKEN) return;
    await work().catch((thrown: unknown) => {
      const error = explain(thrown);
      if (!(error instanceof UserError)) console.error(error);
    });
  }

  /** The bot that people can ask for alerts, if there is one. */
  async bot(): Promise<string | undefined> {
    this.setup ??= botName(this.ctx.storage, this.env);
    const name = await this.setup;
    // A failure is tried again, but not for everyone who opens a page.
    if (!name) setTimeout(() => (this.setup = undefined), 60_000);
    return name;
  }
  private setup?: Promise<string | undefined>;

  /** Answers someone who wrote to the bot. Telegram takes the reply from our answer. */
  async hear(secret: string, update: string): Promise<Answer> {
    const { TELEGRAM_TOKEN } = this.env;
    if (!TELEGRAM_TOKEN || secret !== secretOf(TELEGRAM_TOKEN)) {
      return { status: 401, body: { error: "Only Telegram can use this address." } };
    }
    const { chat, text } = JSON.parse(update).message ?? {};
    if (chat?.type !== "private" || typeof text !== "string") return { status: 200, body: {} };
    const reply = await hear(this.ctx.storage, chat.id, text, () => this.unclaimed());
    const body = { method: "sendMessage", chat_id: chat.id, text: reply };
    return { status: 200, body: { ...body, link_preview_options: { is_disabled: true } } };
  }

  /** The list for everyone who writes within five minutes, so that nobody can make us read it often. */
  private unclaimed(): ReturnType<typeof readUnclaimed> {
    if (!this.list || this.list.until < Date.now()) {
      const read = readUnclaimed();
      this.list = { read, until: Date.now() + 300_000 };
      read.catch(() => (this.list = undefined));
    }
    return this.list.read;
  }
  private list?: { read: ReturnType<typeof readUnclaimed>; until: number };

  /** Once an hour: money on the main network that may soon be taken back. */
  async remind(): Promise<void> {
    await this.alerts(() => remind(this.ctx.storage, this.env));
  }

  /** Pays the fee of one call. */
  async pay(text: string): Promise<Answer> {
    if (this.waiting >= MAX_WAITING) return BUSY;
    this.waiting++;
    return this.inTurn(() =>
      answerTo(async () => pay(await account(this.ctx.storage), text, new Uint8Array(wasm))),
    ).finally(() => this.waiting--);
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.last.then(work);
    this.last = turn.catch(() => {});
    return turn;
  }

  async table(hash: string): Promise<string | undefined> {
    return this.ctx.storage.get(`table ${hash}`);
  }
}

/** Says what a person can put right. Anything else is a bug, and is logged without details. */
async function answerTo(work: () => Promise<object>): Promise<Answer> {
  try {
    return { status: 200, body: await work() };
  } catch (thrown) {
    const error = explain(thrown);
    if (error instanceof SyntaxError || error instanceof TypeError) {
      return { status: 400, body: { error: "This is not a Second Round table file." } };
    }
    if (error instanceof UserError || error instanceof TableError) {
      const code = error instanceof UserError ? error.code : undefined;
      return { status: 400, body: { error: error.message, code } };
    }
    console.error(error);
    return { status: 500, body: { error: "The service failed." } };
  }
}

const ANYONE = { "access-control-allow-origin": "*" };

const json = ({ status, body }: Answer) => Response.json(body, { status });

const refuse = (status: number, error: string) => json({ status, body: { error } });

/** One IPv6 customer has at least 2^64 addresses, so the first four groups count as one. */
/** The name in a table file, or nothing if the file is not what we expect. A lead wrote it. */
export function nameOf(text = ""): string {
  try {
    const { name } = JSON.parse(text) as { name?: unknown };
    return typeof name === "string" ? name.slice(0, 120) : "";
  } catch {
    return "";
  }
}

export function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [start = ""] = ip.split("::");
  return [...start.split(":"), "0", "0", "0"].slice(0, 4).join(":");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const [, api, kind, id = ""] = new URL(request.url).pathname.split("/");
    const open = ["tables", "repayments", "addresses"].includes(kind ?? "");
    const known = open || (!id && ["fees", "alerts", "telegram"].includes(kind ?? ""));
    if (api !== "api" || !known) {
      return env.ASSETS.fetch(request); // the 404 page
    }
    const desk = env.DESK.getByName("testnet");

    if (kind === "tables" && request.method === "GET") {
      const text = /^[0-9a-f]{64}$/.test(id) && (await desk.table(id));
      if (!text) return refuse(404, "Nobody shared this table here.");
      return new Response(text, {
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=31536000, immutable",
          ...ANYONE,
        },
      });
    }
    if (kind === "repayments") {
      // For wallets and explorers on other sites. Nothing here is private.
      if (request.method !== "GET") return refuse(405, "This address does not do that.");
      const { status, body } = id
        ? await desk.status(id)
        : {
            status: 200,
            body: { repayments: await desk.repayments(), names: await desk.names() },
          };
      return Response.json(body, {
        status,
        headers: { "cache-control": "public, max-age=60", ...ANYONE },
      });
    }
    if (kind === "alerts" && request.method === "GET") {
      return json({ status: 200, body: { bot: (await desk.bot()) ?? null } });
    }
    if (kind === "addresses") {
      if (request.method !== "GET") return refuse(405, "This address does not do that.");
      if (!StrKey.isValidEd25519PublicKey(id) && !StrKey.isValidContract(id)) {
        return refuse(400, "This is not a Stellar address. It starts with G or C.");
      }
      // Each answer reads an account from testnet, so this one is limited.
      const key = network(request.headers.get("cf-connecting-ip") ?? "");
      if (!(await env.LIMIT.limit({ key })).success) {
        return refuse(429, "Too many requests. Wait a minute.");
      }
      const { status, body } = await desk.standing(id);
      return Response.json(body, { status, headers: { "cache-control": "no-store", ...ANYONE } });
    }
    if (request.method !== (kind === "tables" ? "PUT" : "POST")) {
      return refuse(405, "This address does not do that.");
    }
    if (kind === "alerts") return refuse(405, "This address does not do that.");
    if (kind === "telegram") {
      // Telegram writes for everyone from a few addresses, so they are not limited.
      const secret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
      const short = Number(request.headers.get("content-length") ?? MAX_BYTES) < 100_000;
      if (secret.length !== 64 || !short) return refuse(401, "Only Telegram can use this address.");
      return json(await desk.hear(secret, await request.text()));
    }
    const key = network(request.headers.get("cf-connecting-ip") ?? "");
    if (!(await env.LIMIT.limit({ key })).success) {
      return refuse(429, "Too many requests. Wait a minute.");
    }
    if (Number(request.headers.get("content-length") ?? Number.POSITIVE_INFINITY) > MAX_BYTES) {
      return refuse(413, "This is larger than 1 MB.");
    }
    const text = await request.text();
    return json(await (kind === "fees" ? desk.pay(text) : desk.save(id, text)));
  },

  async scheduled(_: unknown, env: Env): Promise<void> {
    await env.DESK.getByName("testnet").remind();
  },
};

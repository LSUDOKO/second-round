import { DurableObject } from "cloudflare:workers";
import wasm from "../deployments/second_round.wasm";
import { explain, UserError } from "../src/lib/errors";
import { hashOf, TableError } from "../src/lib/file";
import { checkRepayment } from "../src/lib/repayment";
import { account, pay } from "./fees";

type Env = {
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
 * Keeps published tables, so that a link is enough to claim, and pays network fees, so that a
 * person with no XLM can. It cannot change a table: it is found by its hash, and whoever reads it
 * compares that hash with the contract's.
 */
export class Desk extends DurableObject<Env> {
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  /** Stores a table only if a Second Round contract on testnet already names it. */
  async save(contract: string, text: string): Promise<Answer> {
    return answer(async () => {
      await checkRepayment(contract, text, new Uint8Array(wasm));
      const hash = hashOf(text).toHex();
      await this.ctx.storage.put(`table ${hash}`, text);
      return { hash };
    });
  }

  /** Pays the fee of one claim or delivery. An account can only send one call at a time. */
  async pay(text: string): Promise<Answer> {
    if (this.waiting >= MAX_WAITING) return BUSY;
    this.waiting++;
    const turn = this.last.then(() =>
      answer(async () => pay(await account(this.ctx.storage), text, new Uint8Array(wasm))),
    );
    this.last = turn;
    return turn.finally(() => this.waiting--);
  }

  async table(hash: string): Promise<string | undefined> {
    return this.ctx.storage.get(`table ${hash}`);
  }
}

/** Says what a person can put right. Anything else is a bug, and is logged without details. */
async function answer(work: () => Promise<object>): Promise<Answer> {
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

const json = ({ status, body }: Answer) => Response.json(body, { status });

const refuse = (status: number, error: string) => json({ status, body: { error } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const [, api, kind, id = ""] = new URL(request.url).pathname.split("/");
    if (api !== "api" || !(kind === "tables" || (kind === "fees" && !id))) {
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
        },
      });
    }
    if (request.method !== (kind === "tables" ? "PUT" : "POST")) {
      return refuse(405, "This address does not do that.");
    }
    const key = request.headers.get("cf-connecting-ip") ?? "";
    if (!(await env.LIMIT.limit({ key })).success) {
      return refuse(429, "Too many requests. Wait a minute.");
    }
    if (Number(request.headers.get("content-length") ?? Number.POSITIVE_INFINITY) > MAX_BYTES) {
      return refuse(413, "This is larger than 1 MB.");
    }
    const text = await request.text();
    return json(await (kind === "fees" ? desk.pay(text) : desk.save(id, text)));
  },
};

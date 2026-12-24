import { DurableObject } from "cloudflare:workers";
import wasm from "../deployments/second_round.wasm";
import { explain, UserError } from "../src/lib/errors";
import { hashOf, TableError } from "../src/lib/file";
import { checkRepayment } from "../src/lib/repayment";

type Env = {
  DESK: { getByName(name: string): Desk };
  ASSETS: { fetch(request: Request): Promise<Response> };
  LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
};
type Answer = { status: number; body: object | string };

/** The Comet table has 1,058 rows and is a quarter of this. */
const MAX_BYTES = 1_000_000;

/**
 * Keeps published tables, so that a link is enough to claim. It cannot change one: a table is
 * found by its hash, and whoever reads it compares that hash with the contract's.
 */
export class Desk extends DurableObject<Env> {
  /** Stores a table only if a Second Round contract on testnet already names it. */
  async save(contract: string, text: string): Promise<Answer> {
    return answer(async () => {
      await checkRepayment(contract, text, new Uint8Array(wasm));
      const hash = hashOf(text).toHex();
      await this.ctx.storage.put(`table ${hash}`, text);
      return { hash };
    });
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
      return { status: 400, body: { error: error.message } };
    }
    console.error(error);
    return { status: 500, body: { error: "The service failed." } };
  }
}

const json = ({ status, body }: Answer) => Response.json(body, { status });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const [, api, kind, id = ""] = new URL(request.url).pathname.split("/");
    if (api !== "api" || kind !== "tables") return env.ASSETS.fetch(request); // the 404 page
    const desk = env.DESK.getByName("testnet");

    if (request.method === "GET" && /^[0-9a-f]{64}$/.test(id)) {
      const text = await desk.table(id);
      if (!text) return json({ status: 404, body: { error: "Nobody shared this table here." } });
      return new Response(text, {
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=31536000, immutable",
        },
      });
    }
    if (request.method !== "PUT") return json({ status: 405, body: { error: "Use GET or PUT." } });

    const key = request.headers.get("cf-connecting-ip") ?? "";
    if (!(await env.LIMIT.limit({ key })).success) {
      return json({ status: 429, body: { error: "Too many requests. Wait a minute." } });
    }
    if (Number(request.headers.get("content-length") ?? Number.POSITIVE_INFINITY) > MAX_BYTES) {
      return json({ status: 413, body: { error: "The table is larger than 1 MB." } });
    }
    return json(await desk.save(id, await request.text()));
  },
};

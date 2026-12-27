import { expect, mock, test } from "bun:test";
import saved from "../../deployments/testnet.json";
import { hashOf } from "../../src/lib/file";
import { secretOf } from "../../worker/alerts";

mock.module("cloudflare:workers", () => ({ DurableObject: class {} }));
mock.module("../../deployments/second_round.wasm", () => ({ default: new ArrayBuffer(0) }));
const { default: service, network, nameOf, Desk } = await import("../../worker/index");

const text = await Bun.file("deployments/testnet-table.json").text();
const hash = hashOf(text).toHex();

/** The service with a desk that already holds one table and accepts any other. */
function ask(path: string, init: RequestInit = {}, calm = true) {
  const stored: string[] = [];
  const desk = {
    table: async (id: string) => (id === hash ? text : undefined),
    pay: async (call: string) => {
      stored.push(call);
      return { status: 200, body: {} };
    },
    save: async (contract: string) => {
      stored.push(contract);
      return { status: 200, body: { hash } };
    },
    bot: async () => undefined,
    repayments: async () => [saved.contract],
    names: async () => ({ [saved.contract]: nameOf(text) }),
    standing: async (address: string) => {
      stored.push(address);
      return { status: 200, body: { address, repayments: [] } };
    },
    status: async (contract: string) =>
      contract === saved.contract
        ? { status: 200, body: { contract } }
        : { status: 404, body: { error: "Nobody shared this repayment here." } },
    hear: async (secret: string, update: string) => {
      stored.push(secret, update);
      return { status: 200, body: {} };
    },
  };
  const env = {
    DESK: { getByName: () => desk },
    LIMIT: { limit: async () => ({ success: calm }) },
    ASSETS: { fetch: async () => new Response("the page for a missing address", { status: 404 }) },
  };
  const request = new Request(`https://site.test${path}`, init);
  return service.fetch(request, env as never).then((answer) => ({ answer, stored }));
}
const upload = (length: number) => ({
  method: "PUT",
  body: text,
  headers: { "content-length": `${length}` },
});

test("a shared table comes back exactly as it was, and only by its hash", async () => {
  const { answer } = await ask(`/api/tables/${hash}`);
  expect(hashOf(await answer.text()).toHex()).toBe(hash);
  expect((await ask(`/api/tables/${"0".repeat(64)}`)).answer.status).toBe(404);
  expect((await ask("/api/tables/../secret")).answer.status).toBe(404);
});

test("uploads are limited in number and size", async () => {
  const path = `/api/tables/${saved.contract}`;
  expect((await ask(path, upload(text.length))).stored).toEqual([saved.contract]);
  const busy = await ask(path, upload(text.length), false);
  expect([busy.answer.status, busy.stored]).toEqual([429, []]);
  const large = await ask(path, upload(1_000_001));
  expect([large.answer.status, large.stored]).toEqual([413, []]);
  expect((await ask(path, { method: "DELETE" })).answer.status).toBe(405);
});

test("a call to pay for is passed on, within the same limits", async () => {
  const post = (size: number) => ({ ...upload(size), method: "POST" });
  expect((await ask("/api/fees", post(9))).stored).toEqual([text]);
  expect((await ask("/api/fees", post(9), false)).stored).toEqual([]);
  expect((await ask("/api/fees")).answer.status).toBe(405);
});

test("only a message with the right kind of secret reaches the bot", async () => {
  const secret = "a".repeat(64);
  const post = (value: string, size = 9) => ({
    method: "POST",
    body: "{}",
    headers: { "x-telegram-bot-api-secret-token": value, "content-length": `${size}` },
  });
  expect((await ask("/api/telegram", post(secret), false)).stored).toEqual([secret, "{}"]);
  for (const bad of [post(""), post("guess"), post(secret, 100_000)]) {
    const { answer, stored } = await ask("/api/telegram", bad);
    expect([answer.status, stored]).toEqual([401, []]);
  }
  expect((await ask("/api/telegram")).answer.status).toBe(405);
  expect(await (await ask("/api/alerts")).answer.json()).toEqual({ bot: null });
  expect((await ask("/api/alerts", upload(9))).answer.status).toBe(405);
  expect((await ask("/api/alerts/x")).answer.status).toBe(404);
});

test("the desk itself refuses a message with another secret", async () => {
  const desk = Object.assign(Object.create(Desk.prototype), {
    env: { TELEGRAM_TOKEN: "123:made-up" },
    ctx: { storage: { get: async () => undefined, put: async () => {} } },
  }) as InstanceType<typeof Desk>;
  const update = JSON.stringify({ message: { chat: { id: 7, type: "private" }, text: "/start" } });
  expect((await desk.hear("a".repeat(64), update)).status).toBe(401);
  expect(await desk.hear(secretOf("123:made-up"), update)).toMatchObject({
    status: 200,
    body: { method: "sendMessage", chat_id: 7 },
  });
});

test("any site may read the shared repayments, and nobody may write them", async () => {
  const { answer } = await ask("/api/repayments");
  expect(await answer.json()).toEqual({
    repayments: [saved.contract],
    names: { [saved.contract]: JSON.parse(text).name },
  });
  expect(answer.headers.get("access-control-allow-origin")).toBe("*");
  const one = await ask(`/api/repayments/${saved.contract}`);
  expect(await one.answer.json()).toEqual({ contract: saved.contract });
  expect((await ask("/api/repayments/CABC")).answer.status).toBe(404);
  expect((await ask("/api/repayments", { method: "POST" })).answer.status).toBe(405);
  expect((await ask(`/api/tables/${hash}`)).answer.headers.get("access-control-allow-origin")).toBe(
    "*",
  );
});

test("an address is looked up only if it is one, and within the limit", async () => {
  const lead = "GAIZXQXU2LXWQCWPBB33ZMRCO36FGRRSTQCGROAAUZZXLARWO3JZZYMZ";
  const { answer, stored } = await ask(`/api/addresses/${lead}`);
  expect([await answer.json(), stored]).toEqual([{ address: lead, repayments: [] }, [lead]]);
  expect(answer.headers.get("access-control-allow-origin")).toBe("*");
  expect((await ask(`/api/addresses/${saved.contract}`)).stored).toEqual([saved.contract]);
  expect((await ask("/api/addresses/GABC")).answer.status).toBe(400);
  expect((await ask(`/api/addresses/${lead}`, {}, false)).answer.status).toBe(429);
  expect((await ask(`/api/addresses/${lead}`, { method: "POST" })).answer.status).toBe(405);
});

test("the desk reads a repayment once for everyone who asks in the same minute", async () => {
  const watched = [
    { contract: saved.contract, hash, shared: 1 },
    { contract: "COLD", hash },
  ];
  const desk = Object.assign(Object.create(Desk.prototype), {
    env: {},
    read: new Map(),
    ctx: { storage: { get: async () => watched } },
  }) as InstanceType<typeof Desk>;
  expect(await desk.repayments()).toEqual([saved.contract, "COLD"]);
  expect((await desk.status("CNOBODY")).status).toBe(404);
});

test("a repayment is listed under the name its lead gave it, and a strange file under none", () => {
  expect(nameOf(text)).toBe(JSON.parse(text).name);
  expect(nameOf(JSON.stringify({ name: "x".repeat(500) }))).toHaveLength(120);
  expect(nameOf(JSON.stringify({ name: 7 }))).toBe("");
  expect(nameOf("not a table")).toBe("");
  expect(nameOf(undefined)).toBe("");
});

test("every other address is left to the site's own pages", async () => {
  expect(await (await ask("/nothing-here")).answer.text()).toContain("missing address");
});

test("the addresses of one IPv6 customer share one limit", () => {
  expect(network("203.0.113.7")).toBe("203.0.113.7");
  expect(network("2001:db8:1:2:3:4:5:6")).toBe(network("2001:db8:1:2:ffff::1"));
  expect(network("2001:db8::1")).toBe("2001:db8:0:0");
  expect(network("2001:db8:1:2::1")).not.toBe(network("2001:db8:1:3::1"));
});

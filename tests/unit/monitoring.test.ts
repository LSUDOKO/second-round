import { afterAll, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { cpus, hostname } from "node:os";
import { Keypair } from "@stellar/stellar-sdk";
import { scrub } from "../../src/lib/monitoring";

// Each of these starts another process, which is slow on a busy machine.
setDefaultTimeout(30_000);

/** Stands in for Sentry and keeps the exact bytes it is sent. */
const got: string[] = [];
const sentry = Bun.serve({
  port: 0,
  async fetch(request) {
    const raw = new Uint8Array(await request.arrayBuffer());
    const gzip = request.headers.get("content-encoding") === "gzip";
    got.push(new TextDecoder().decode(gzip ? Bun.gunzipSync(raw) : raw));
    return new Response("{}");
  },
});
afterAll(() => sentry.stop(true));
beforeEach(() => {
  got.length = 0;
});

const DSN = `http://abc@127.0.0.1:${sentry.port}/1`;
const key = Keypair.random();
const payload = Buffer.from(crypto.getRandomValues(new Uint8Array(200))).toString("base64");
const EVM = `0x${"8fE6B999Dc".repeat(4)}`;
const command = new URL("../../src/cli/run.ts", import.meta.url).pathname;

async function crash(error: string, env: Record<string, string>) {
  const code = `
    import { run } from ${JSON.stringify(command)};
    import { UserError } from ${JSON.stringify(command.replace("cli/run", "lib/errors"))};
    process.argv.length = 2;
    await run("test", 0, async () => { throw ${error}; });`;
  const child = Bun.spawn([process.execPath, "-e", code], {
    env,
    stderr: "pipe",
    stdout: "ignore",
  });
  const said = await new Response(child.stderr).text();
  return { exit: await child.exited, said };
}

test("a bug is reported without keys, addresses, payloads or machine details", async () => {
  const text = `${key.publicKey()} ${key.secret()} ${EVM} ${payload}`;
  const bug = `new Error("bug: ${text}", { cause: new Error("cause: ${text}") })`;
  expect((await crash(bug, { SECOND_ROUND_SENTRY_DSN: DSN })).exit).toBe(1);

  const sent = got.join("\n");
  expect(got.filter((envelope) => envelope.includes('"type":"event"'))).toHaveLength(1);
  expect(sent).toContain("bug: [redacted]");
  const planted = [
    key.publicKey().slice(0, 20),
    key.secret().slice(0, 20),
    payload.slice(0, 30),
    EVM.slice(2, 20),
    hostname(),
    cpus()[0]?.model ?? "no model",
  ];
  for (const secret of planted) expect(sent).not.toContain(secret);
});

test("a failure the person can fix is explained, not reported", async () => {
  const result = await crash(`new UserError("NothingDue")`, { SECOND_ROUND_SENTRY_DSN: DSN });
  expect(result).toEqual({ exit: 1, said: "Nothing is due right now.\n" });
  expect(got).toEqual([]);
});

test("nothing is sent without our own DSN", async () => {
  await crash(`new Error("bug")`, { SENTRY_DSN: DSN });
  expect(got).toEqual([]);
});

test("scrub also cleans links, cut-off keys, object keys and home folders", () => {
  const address = key.publicKey();
  const clean = JSON.stringify(
    scrub({
      [address]: 1,
      link: `https://example.com/accounts/${address}?a=1`,
      cut: address.slice(0, 45),
      inUrl: encodeURIComponent(payload),
      path: "/home/someone/app/src/story.ts",
      ordinary: "Row 12 was refused",
    }),
  );
  expect(clean).not.toContain(address.slice(0, 20));
  expect(clean).not.toContain("someone");
  expect(clean).toContain("Row 12 was refused");
  expect(clean).toContain("~/app/src/story.ts");
});

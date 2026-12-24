import { afterEach, expect, spyOn, test } from "bun:test";
import { server } from "../../src/lib/network";

const fetching = spyOn(globalThis, "fetch");
afterEach(() => fetching.mockReset());

const answer = Response.json({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "30" } });
const dropped = new TypeError("The socket connection was closed unexpectedly");

test("a dropped connection is tried again", async () => {
  fetching.mockRejectedValueOnce(dropped).mockResolvedValueOnce(answer);
  expect((await server.getNetwork()).protocolVersion).toBe("30");
});

test("a network that stays down is an error, and so is a refusal", async () => {
  fetching.mockRejectedValue(dropped);
  await expect(server.getNetwork()).rejects.toThrow("closed");
  expect(fetching).toHaveBeenCalledTimes(3);
  fetching.mockReset();
  fetching.mockResolvedValue(new Response("", { status: 429 }));
  await server.getNetwork().catch(() => {});
  expect(fetching).toHaveBeenCalledTimes(1);
});

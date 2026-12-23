import { expect, test } from "bun:test";
import { Keypair } from "@stellar/stellar-sdk";
import type { Client } from "../../src/generated/client";
import { UserError } from "../../src/lib/errors";
import { claimAll, deliver, type Pool } from "../../src/lib/repayment";

const person = () => Keypair.random().publicKey();
const [ANA, BEN, CAM] = [person(), person(), person()];
const row = (payTo: string) => ({
  claimant: payTo,
  payTo,
  owed: 100n,
  prior: 0n,
  catchUp: 0n,
});
const pool = (asset: string, ...people: string[]): Pool => ({ asset, rows: people.map(row) });

/** A transaction whose simulation says one thing, and whose sending may do another. */
const transaction = <T>(result: T, sent: () => T = () => result) => ({
  result,
  signAuthEntries: async () => {},
  simulate: async () => {},
  signAndSend: async () => ({ result: sent(), sendTransactionResponse: { hash: "sent" } }),
});

type Batch = { rows: { index: number }[] };
const indexes = ({ rows }: Batch) => rows.map(({ index }) => index);
const refusal = (code: number) => new Error(`HostError: Error(Contract, #${code})`);
const TOKEN_REFUSED = 113;

test("people who cannot receive are left out of the transaction and reported", async () => {
  const asked: number[][] = [];
  const client = {
    deliver: async (batch: Batch) => {
      asked.push(indexes(batch));
      const skipped = indexes(batch).includes(1) ? [[1, 13]] : [];
      return transaction({ paid: 200n, skipped });
    },
  } as unknown as Client;
  const [done] = await deliver(client, pool("CMOCK", ANA, BEN, CAM));
  expect(asked).toEqual([
    [0, 1, 2],
    [0, 2],
  ]);
  expect(done).toEqual({ hash: "sent", paid: 200n, skipped: [{ row: 1, code: 13 }] });
});

test("someone who is refused only when it is sent is reported too", async () => {
  const client = {
    deliver: async () =>
      transaction({ paid: 200n, skipped: [] as number[][] }, () => ({
        paid: 100n,
        skipped: [[0, 11]],
      })),
  } as unknown as Client;
  const [done] = await deliver(client, pool("CMOCK", ANA, BEN));
  expect(done).toMatchObject({ paid: 100n, skipped: [{ row: 0, code: 11 }] });
});

test("a batch that the network refuses is simulated and sent again, three times at most", async () => {
  let sent = 0;
  const failing = (times: number) =>
    ({
      deliver: async () =>
        transaction({ paid: 100n, skipped: [] }, () => {
          if (++sent <= times) throw new Error("the footprint changed");
          return { paid: 100n, skipped: [] };
        }),
    }) as unknown as Client;
  expect(await deliver(failing(2), pool("CMOCK", ANA))).toMatchObject([{ paid: 100n }]);
  sent = 0;
  const stuck = await deliver(failing(9), pool("CMOCK", ANA)).catch((error) => error);
  expect(stuck.message).toContain("the footprint changed");
  expect(sent).toBe(3);
});

/** A contract that pays every claim, except those that include a refused asset. */
function claims(refused: string[], code = TOKEN_REFUSED) {
  const asked: string[][] = [];
  const client = {
    claim: async ({ claims }: { claims: { asset: string }[] }) => {
      const assets = claims.map(({ asset }) => asset);
      asked.push(assets);
      if (assets.some((asset) => refused.includes(asset))) throw refusal(code);
      return transaction(5n);
    },
  } as unknown as Client;
  const collect = (...pools: Pool[]) => claimAll(client, pools, ANA, async () => ({}) as never, 1n);
  return { asked, collect };
}

test("everything is collected with one signature", async () => {
  const { asked, collect } = claims([]);
  const done = await collect(pool("CA", ANA), pool("CB", BEN), pool("CC", ANA));
  expect(done).toEqual([{ assets: ["CA", "CC"], hash: "sent", xlm: 5n }]);
  expect(asked).toEqual([["CA", "CC"]]);
});

test("one refused asset does not stop the others", async () => {
  const { asked, collect } = claims(["CB"]);
  const done = await collect(pool("CA", ANA), pool("CB", ANA), pool("CC", ANA));
  expect(asked).toEqual([["CA", "CB", "CC"], ["CA"], ["CB"], ["CC"]]);
  expect(done).toMatchObject([
    { hash: "sent" },
    { refused: { code: "TokenRefused" } },
    { hash: "sent" },
  ]);
});

test("any other refusal stops at once", async () => {
  const { asked, collect } = claims(["CA"], 110);
  const failure = await collect(pool("CA", ANA), pool("CB", ANA)).catch((error) => error);
  expect(failure).toBeInstanceOf(UserError);
  expect(asked).toHaveLength(1);
});

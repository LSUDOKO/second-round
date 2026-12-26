import { afterEach, expect, spyOn, test } from "bun:test";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { type AssembledTransaction, SentTransaction } from "@stellar/stellar-sdk/contract";
import { PASSPHRASE, server, signerOf, submit } from "../../src/lib/network";
import { send } from "../../src/lib/repayment";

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

test("a person's wallet and the sender each sign once, whichever of them is the source", async () => {
  const [sender, wallet, other] = [Keypair.random(), Keypair.random(), Keypair.random()];
  const spies = [
    spyOn(server, "getAccount").mockImplementation(async (id) => new Account(id, "1")),
    spyOn(server, "sendTransaction").mockImplementation(
      async () => ({ status: "PENDING", hash: "sent" }) as never,
    ),
    spyOn(server, "pollTransaction").mockImplementation(
      async () => ({ status: "SUCCESS" }) as never,
    ),
  ];
  const pay = Operation.payment({
    destination: other.publicKey(),
    asset: Asset.native(),
    amount: "1",
  });
  for (const source of [sender, signerOf(sender)]) {
    await submit(source, [pay], [other], signerOf(wallet));
    const [tx] = (spies[1]?.mock.lastCall ?? []) as unknown as [Transaction];
    const signed = [wallet, sender, other].map((key) => `${key.sign(tx.hash())}`);
    expect(tx.signatures.map(({ signature }) => `${signature.toBytes()}`)).toEqual(signed);
  }
  for (const spy of spies) spy.mockRestore();
});

test("a transaction that may have landed is never called a failure", async () => {
  const [sender, other] = [Keypair.random(), Keypair.random()];
  const account = spyOn(server, "getAccount").mockImplementation(
    async (id) => new Account(id, "1"),
  );
  const pay = Operation.bumpSequence({ bumpTo: "2", source: other.publicKey() });
  const rpc = (result: object) => Response.json({ jsonrpc: "2.0", id: 1, result });
  const hash = "ab".repeat(32);
  // The network took it, its answer was lost, and the second answer calls it a duplicate.
  fetching
    .mockRejectedValueOnce(dropped)
    .mockResolvedValueOnce(rpc({ status: "DUPLICATE", hash }))
    .mockResolvedValue(rpc({ status: "SUCCESS", latestLedger: 1 }));
  const poll = spyOn(server, "pollTransaction").mockImplementation(
    async () => ({ status: "SUCCESS" }) as never,
  );
  expect((await submit(sender, [pay], [other])).hash).toBe(hash);

  // The network stopped answering after it took the transaction, or before we heard that it did.
  const maybe = { code: "Unconfirmed", message: expect.stringMatching(/https:\S+[0-9a-f]{64}$/) };
  poll.mockRejectedValue(dropped);
  fetching.mockReset();
  fetching.mockResolvedValue(rpc({ status: "PENDING", hash }));
  await expect(submit(sender, [pay], [other])).rejects.toMatchObject(maybe);
  fetching.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(submit(sender, [pay], [other])).rejects.toMatchObject(maybe);
  account.mockRestore();
  poll.mockRestore();
});

test("the same holds for a contract call, such as creating a repayment or a deposit", async () => {
  const key = Keypair.random();
  const signed = new TransactionBuilder(new Account(key.publicKey(), "1"), {
    fee: "100",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: "2" }))
    .setTimeout(60)
    .build();
  signed.sign(key);
  // What the library does once a wallet has signed: it sends, then asks until there is an end.
  const call = {
    signed,
    result: 0,
    options: { server, timeoutInSeconds: 5, parseResultXdr: () => "made" },
  } as unknown as AssembledTransaction<unknown>;
  call.signAndSend = () => SentTransaction.init(call);
  const rpc = (result: object) => Response.json({ jsonrpc: "2.0", id: 1, result });
  const hash = signed.hash().toHex();
  const end = spyOn(server, "getTransaction").mockImplementation(
    async () => ({ status: "SUCCESS", returnValue: {} }) as never,
  );
  fetching.mockRejectedValueOnce(dropped).mockResolvedValueOnce(rpc({ status: "DUPLICATE", hash }));
  expect(await send(Promise.resolve(call))).toEqual({ hash, result: "made" });
  // The second answer can also be an error, once the first sending is final.
  fetching.mockRejectedValueOnce(dropped).mockResolvedValueOnce(rpc({ status: "ERROR", hash }));
  expect((await send(Promise.resolve(call))).hash).toBe(hash);

  end.mockRejectedValue(dropped);
  fetching.mockResolvedValue(rpc({ status: "PENDING", hash }));
  await expect(send(Promise.resolve(call))).rejects.toMatchObject({
    code: "Unconfirmed",
    message: expect.stringContaining(`/tx/${hash}`),
  });
  end.mockRestore();
});

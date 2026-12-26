import { expect, test } from "bun:test";
import {
  Account,
  Address,
  Asset,
  Keypair,
  nativeToScVal,
  Operation,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import open from "../../deployments/open.json";
import saved from "../../deployments/testnet.json";
import { FORWARDER } from "../../src/lib/bridge";
import { PASSPHRASE, sendAgain } from "../../src/lib/network";
import { OBJECTIONS } from "../../src/lib/objections";
import { parseCall } from "../../worker/fees";
import crossed from "./circle-message.json";

const me = Keypair.random().publicKey();
const func = (
  name: string,
  contract = saved.contract,
  args = [nativeToScVal(1n, { type: "i64" })],
) =>
  xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(contract).toScAddress(),
      functionName: name,
      args,
    }),
  );
const signedBy = (credentials: xdr.SorobanCredentials, name: string) => [
  new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        (func(name) as xdr.HostFunctionInvokeContract).invokeContract,
      ),
      subInvocations: [],
    }),
  }),
];
const payee = xdr.SorobanCredentials.sorobanCredentialsAddress(
  new xdr.SorobanAddressCredentials({
    address: Address.fromString(me).toScAddress(),
    nonce: 1n,
    signatureExpirationLedger: 1,
    signature: xdr.ScVal.scvVoid(),
  }),
);
const service = xdr.SorobanCredentials.sorobanCredentialsSourceAccount();

const envelope = (...operations: ReturnType<typeof Operation.payment>[]) => {
  const source = new Account(me, "0");
  const tx = new TransactionBuilder(source, { fee: "0", networkPassphrase: PASSPHRASE });
  for (const operation of operations) tx.addOperation(operation);
  return tx.setTimeout(0).build().toXDR();
};
const call = (name: string, auth: xdr.SorobanAuthorizationEntry[] = [], source?: string) =>
  Operation.invokeHostFunction({ func: func(name), auth, source });

test("the service pays for a signed claim, a count and a delivery", () => {
  expect(parseCall(envelope(call("claim", signedBy(payee, "claim"))))).toMatchObject({
    contract: saved.contract,
    name: "claim",
  });
  expect(parseCall(envelope(call("deliver"))).name).toBe("deliver");
  expect(parseCall(envelope(call("count"))).name).toBe("count");
});

test("the service pays for an objection, but only in the contract that keeps them", () => {
  const about = [Address.fromString(open.contract).toScVal()];
  const to = (contract: string, args?: xdr.ScVal[], auth = signedBy(payee, "object")) =>
    envelope(Operation.invokeHostFunction({ func: func("object", contract, args), auth }));
  // Its code is checked next, because the objections contract calls the repayment it is about.
  expect(parseCall(to(OBJECTIONS, about))).toMatchObject({
    name: "object",
    contract: open.contract,
  });
  for (const text of [to(saved.contract, about), to(OBJECTIONS), to(OBJECTIONS, about, [])])
    expect(() => parseCall(text)).toThrow("only pays the fee");
});

test("the service brings in money from another chain, but only for the repayment it names", () => {
  const crossing = (contract: string, message: string) =>
    envelope(
      Operation.invokeContractFunction({
        contract,
        function: "mint_and_forward",
        args: [message, crossed.attestation].map((one) =>
          xdr.ScVal.scvBytes(Uint8Array.fromHex(one.slice(2))),
        ),
      }),
    );
  expect(parseCall(crossing(FORWARDER, crossed.message)).contract).toBe(open.contract);
  expect(() => parseCall(crossing(FORWARDER, "0x00"))).toThrow("does not say where");
  expect(() => parseCall(crossing(saved.contract, crossed.message))).toThrow("only pays the fee");
});

test("the service pays for nothing else, and never signs as itself for someone", () => {
  const payment = Operation.payment({ destination: me, asset: Asset.native(), amount: "1" });
  for (const text of [
    "junk",
    envelope(payment),
    envelope(call("deposit", signedBy(payee, "deposit"))),
    envelope(call("claim", signedBy(service, "claim"))),
    // The network's trial run would fill a missing signature in with the service's own.
    envelope(call("claim")),
    envelope(call("deliver", signedBy(service, "deliver"))),
    envelope(call("deliver", [], me)),
    envelope(call("deliver"), call("deliver")),
  ]) {
    expect(() => parseCall(text)).toThrow("only pays the fee of a claim");
  }
});

test("a call that met another one on the ledger is sent again, and nothing else is", async () => {
  const failing = (message: string, times: number) => {
    let sent = 0;
    const send = async () => {
      if (++sent <= times) throw new Error(message);
      return "sent";
    };
    return { send, sent: () => sent };
  };
  const met = failing("Transaction abc FAILED", 2);
  expect(await sendAgain(met.send)).toBe("sent");
  const always = failing("Transaction abc FAILED", 9);
  await expect(sendAgain(always.send)).rejects.toThrow("FAILED");
  const refused = failing("HostError: Error(Contract, #203)", 9);
  await expect(sendAgain(refused.send)).rejects.toThrow("#203");
  expect([met.sent(), always.sent(), refused.sent()]).toEqual([3, 3, 1]);
});

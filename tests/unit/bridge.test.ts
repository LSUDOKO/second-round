import { expect, test } from "bun:test";
import { StrKey } from "@stellar/stellar-sdk";
import open from "../../deployments/open.json";
import { burnTerms, FORWARDER, findSigned, parseMessage, STELLAR } from "../../src/lib/bridge";
import signed from "./circle-message.json";

const message = () => Uint8Array.fromHex(signed.message.slice(2));

test("a burn names Circle's forwarder twice, and the repayment in the hook", () => {
  const terms = burnTerms(open.contract);
  const forwarder = `0x${StrKey.decodeContract(FORWARDER).toHex()}`;
  expect(terms).toMatchObject({
    destinationDomain: STELLAR,
    mintRecipient: forwarder,
    destinationCaller: forwarder,
  });
  // What the burn on Arc Testnet really carried, as Circle signed it.
  expect(signed.message.endsWith(terms.hookData.slice(2))).toBe(true);
  expect(() => burnTerms("GABC")).toThrow("not a contract address");
});

test("a signed message says how much came, from whom and for which repayment", () => {
  expect(parseMessage(message())).toEqual({
    source: 26,
    amount: 10_000_000n,
    sender: "0xd8fa6c9dd18dd91bfc345b336c1ea697550bf6dd",
    to: open.contract,
  });
  const paidFee = message();
  paidFee[148 + 164 + 31] = 5;
  expect(parseMessage(paidFee).amount).toBe(9_999_950n);
});

test("a message that would not reach a repayment is refused", () => {
  expect(() => parseMessage(message().slice(0, 376))).toThrow("does not say where");
  expect(() => parseMessage(message().slice(0, 420))).toThrow("does not say where");
  const elsewhere = message();
  elsewhere[11] = 6;
  expect(() => parseMessage(elsewhere)).toThrow("does not go to Stellar");
  const stranger = message();
  stranger[148 + 36] = 0;
  expect(() => parseMessage(stranger)).toThrow("does not go to Stellar");
});

test("only a transaction hash is looked up", async () => {
  await expect(findSigned(26, "0x12")).rejects.toThrow("not a transaction hash");
});

import { expect, test } from "bun:test";
import { StrKey } from "@stellar/stellar-sdk";
import open from "../../deployments/open.json";
import { blockedBy } from "../../src/lib/receive";
import { returnAddress, sourceId } from "../../src/lib/returns";

test("each source gets its own address of the same contract", () => {
  const address = returnAddress(open.contract, "My exchange");
  expect(address[0]).toBe("W");
  const bytes = StrKey.decodeMuxedContract(address);
  expect(StrKey.encodeContract(bytes.slice(0, 32))).toBe(open.contract);
  expect(new DataView(bytes.slice(32).buffer).getBigUint64(0)).toBe(sourceId("My exchange"));
  expect(returnAddress(open.contract, " my EXCHANGE ")).toBe(address);
  expect(returnAddress(open.contract, "Another")).not.toBe(address);
});

test("an address needs a contract and a name", () => {
  expect(() => returnAddress("GABC", "x")).toThrow("not a contract address");
  expect(() => returnAddress(open.contract, " ")).toThrow("Say who");
});

test("one XLM opens an account, and less does not", () => {
  expect(blockedBy("GNEW", "native", 10_000_000n, undefined)).toBeUndefined();
  expect(blockedBy("GNEW", "native", 9_999_999n, undefined)).toBe("no account");
});

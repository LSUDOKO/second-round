import { expect, test } from "bun:test";
import { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { ObjectionError } from "../../src/generated/objections/types";
import { RepayError } from "../../src/generated/types";
import { explain, UserError } from "../../src/lib/errors";

const code = (message: string) => {
  const error = explain(new Error(message));
  return error instanceof UserError ? error.code : undefined;
};

test("every contract error has a sentence", () => {
  for (const [number, { message }] of Object.entries(RepayError)) {
    expect(code(`HostError: Error(Contract, #${number})`)).toBe(message as UserError["code"]);
  }
});

test("a token's own code is never taken for one of ours", () => {
  expect(code("HostError: Error(Contract, #13)")).toBeUndefined();
});

test("network trouble is told apart from bugs", () => {
  expect(code("Unable to connect. Is the computer able to access the url?")).toBe("NetworkDown");
  expect(code("Request failed with status code 503")).toBe("NetworkDown");
  expect(code("Failed to fetch")).toBe("NetworkDown"); // Chrome
  expect(code("NetworkError when attempting to fetch resource.")).toBe("NetworkDown"); // Firefox
  expect(code("Load failed")).toBe("NetworkDown"); // Safari
  expect(code("socket hang up")).toBe("NetworkDown");
  expect(code("The socket connection was closed unexpectedly")).toBe("NetworkDown"); // Bun
  expect(code("The operation timed out.")).toBe("NetworkDown");
  expect(code("Request failed with status code 429")).toBe("NetworkBusy");
  expect(code("TRY_AGAIN_LATER")).toBe("NetworkBusy");
  const bug = new TypeError("undefined is not an object");
  expect(explain(bug)).toBe(bug);
});

test("a declined signature is not a bug", () => {
  const declined = new AssembledTransaction.Errors.UserRejected("User declined access");
  expect(explain(declined)).toMatchObject({ code: "WalletDeclined" });
});

test("the two contracts never use the same error number", () => {
  const theirs = new Set(Object.keys(ObjectionError));
  expect(Object.keys(RepayError).filter((number) => theirs.has(number))).toEqual([]);
  const refused = (number: number) => explain(new Error(`HostError: Error(Contract, #${number})`));
  expect(refused(101)).toMatchObject({ code: "BadConfig" });
  expect(refused(202)).toMatchObject({ code: "TooLate" });
  expect(refused(6908)).toMatchObject({ code: "AlreadyHere" });
});

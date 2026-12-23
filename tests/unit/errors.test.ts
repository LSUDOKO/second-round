import { expect, test } from "bun:test";
import { AssembledTransaction } from "@stellar/stellar-sdk/contract";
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
  expect(code("TRY_AGAIN_LATER")).toBe("NetworkBusy");
  const bug = new TypeError("undefined is not an object");
  expect(explain(bug)).toBe(bug);
});

test("a declined signature is not a bug", () => {
  const declined = new AssembledTransaction.Errors.UserRejected("User declined access");
  expect(explain(declined)).toMatchObject({ code: "WalletDeclined" });
});

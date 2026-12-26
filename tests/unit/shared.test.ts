import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Account, nativeToScVal, Operation, rpc } from "@stellar/stellar-sdk";
import saved from "../../deployments/testnet.json";
import { server } from "../../src/lib/network";
import { sponsored } from "../../src/lib/shared";

afterEach(() => mock.restore());

test("without the service, a call that met another one on the ledger is sent again", async () => {
  spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 503 }));
  const fund = spyOn(server, "fundAddress").mockResolvedValue({} as never);
  spyOn(server, "getAccount").mockImplementation(async (id) => new Account(id, "1"));
  const trial = spyOn(server, "prepareTransaction").mockImplementation(async (tx) => tx as never);
  spyOn(server, "sendTransaction").mockResolvedValue({ status: "PENDING", hash: "abc" } as never);
  const status = rpc.Api.GetTransactionStatus;
  spyOn(server, "pollTransaction")
    .mockResolvedValueOnce({ status: status.FAILED } as never)
    .mockResolvedValue({ status: status.SUCCESS } as never);

  const call = Operation.invokeContractFunction({
    contract: saved.contract,
    function: "count",
    args: [nativeToScVal(1)],
  });
  expect((await sponsored()(call)).hash).toBe("abc");
  // The same account pays, and the second try begins with a new trial run.
  expect([fund.mock.calls.length, trial.mock.calls.length]).toEqual([1, 2]);
});

/**
 * Publishes the objections contract, and a testnet repayment whose table does not lock for almost a
 * year, so that visitors can object to it. Run it again after a testnet reset.
 */
import { Keypair, Operation, scValToNative } from "@stellar/stellar-sdk";
import { Client } from "../src/generated/objections/client";
import { toTable, toUnits } from "../src/lib/debts";
import { toJson } from "../src/lib/file";
import { clientOptions, contractLink, server, submit } from "../src/lib/network";
import { create, send } from "../src/lib/repayment";

const DAY = 86_400n;
const at = (name: string) => new URL(`../deployments/${name}`, import.meta.url).pathname;
const wasm = (name: string) => Bun.file(at(`${name}.wasm`)).bytes();
const lead = Keypair.random();
await server.fundAddress(lead.publicKey());

const upload = await submit(lead, [
  Operation.uploadContractWasm({ wasm: await wasm("objections") }),
]);
const { result: objections } = await send(
  Client.deploy({
    ...clientOptions(lead),
    wasmHash: scValToNative(upload.value as never) as Uint8Array,
  }),
);

const table = toTable(
  {
    name: "A table that is not locked yet (test XLM)",
    network: "testnet",
    sources: ["Throwaway testnet addresses made by scripts/objections.ts"],
    excluded: [],
    roundOne: { native: { paid: "0", of: "1" } },
  },
  ["500", "300", "200"].map((owed) => {
    const address = Keypair.random().publicKey();
    return { asset: "native", claimant: address, payTo: address, owed: toUnits(owed), paid: 0n };
  }),
);
const { client: repayment } = await create(lead, table, await wasm("second_round"), {
  returnTo: lead.publicKey(),
  notice: 364n * DAY,
  budgetPeriod: DAY,
});
const saved = {
  contract: objections.options.contractId,
  repayment: repayment.options.contractId,
};
await Bun.write(at("objections.json"), `${JSON.stringify(saved, null, 2)}\n`);
await Bun.write(at("objections-table.json"), toJson(table));
console.log(contractLink(saved.contract), contractLink(saved.repayment));

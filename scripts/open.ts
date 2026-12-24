/**
 * Makes the testnet repayment that visitors can send money back to. Its debts are in test XLM,
 * which anyone can get, and are large enough that it never fills up. Run it again after a testnet
 * reset.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { toTable, toUnits } from "../src/lib/debts";
import { toJson } from "../src/lib/file";
import { contractLink, server } from "../src/lib/network";
import { create } from "../src/lib/repayment";

const at = (name: string) => new URL(`../deployments/${name}`, import.meta.url).pathname;
const lead = Keypair.random();
await server.fundAddress(lead.publicKey());

const table = toTable(
  {
    name: "An open repayment (test XLM)",
    network: "testnet",
    sources: ["Throwaway testnet addresses made by scripts/open.ts"],
    excluded: [],
    roundOne: { native: { paid: "0", of: "1" } },
  },
  // Of 100 XLM that come back, they get 50, 30, 15, 4 and 1.
  ["5000000", "3000000", "1500000", "400000", "100000"].map((owed) => {
    const address = Keypair.random().publicKey();
    return { asset: "native", claimant: address, payTo: address, owed: toUnits(owed), paid: 0n };
  }),
);
const { client } = await create(lead, table, await Bun.file(at("second_round.wasm")).bytes(), {
  returnTo: lead.publicKey(),
  notice: 1n,
  budgetPeriod: 1n,
});
const contract = client.options.contractId;
await Bun.write(at("open.json"), `${JSON.stringify({ contract }, null, 2)}\n`);
await Bun.write(at("open-table.json"), toJson(table));
console.log(contractLink(contract));

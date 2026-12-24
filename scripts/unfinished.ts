/**
 * Makes the testnet repayment that the site shows as unfinished: money has come back, and each
 * kind of person who cannot receive it is in the table. Run it again after a testnet reset.
 */
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { toTable, toUnits } from "../src/lib/debts";
import { toJson } from "../src/lib/file";
import { contractId, contractLink, server, submit, waitUntil } from "../src/lib/network";
import { create, read, send } from "../src/lib/repayment";

const at = (name: string) => new URL(`../deployments/${name}`, import.meta.url).pathname;
const MAY_FREEZE = 2; // The issuer keeps the right to freeze an account.

const lead = Keypair.random();
const issuer = Keypair.random();
const people = Array.from({ length: 8 }, () => Keypair.random());
const [ana, ben, cam, frozen, full, bare, bareToo] = people as [
  Keypair,
  Keypair,
  Keypair,
  Keypair,
  Keypair,
  Keypair,
  Keypair,
];
const mock = new Asset("MOCK", issuer.publicKey());
const trust = (who: Keypair, limit?: string) =>
  Operation.changeTrust({ asset: mock, source: who.publicKey(), limit });

await server.fundAddress(lead.publicKey());
await submit(
  lead,
  [
    ...[issuer, ana, ben, cam, frozen, full, bare, bareToo].map((who) =>
      Operation.createAccount({ destination: who.publicKey(), startingBalance: "1.6" }),
    ),
    Operation.setOptions({ source: issuer.publicKey(), setFlags: MAY_FREEZE }),
    ...[lead, ana, ben, cam, frozen].map((who) => trust(who)),
    trust(full, "10"),
    Operation.payment({
      source: issuer.publicKey(),
      destination: lead.publicKey(),
      asset: mock,
      amount: "400",
    }),
    Operation.setTrustLineFlags({
      source: issuer.publicKey(),
      trustor: frozen.publicKey(),
      asset: mock,
      flags: { authorized: false },
    }),
  ],
  [issuer, ana, ben, cam, frozen, full],
);
await submit(lead, [Operation.createStellarAssetContract({ asset: mock })]);

const asset = `MOCK:${issuer.publicKey()}`;
const table = toTable(
  {
    name: "An unfinished repayment (MOCK money)",
    network: "testnet",
    sources: ["Throwaway testnet accounts made by scripts/unfinished.ts"],
    excluded: [],
    roundOne: { [asset]: { paid: "0", of: "1" } },
  },
  people.map((who) => ({
    asset,
    claimant: who.publicKey(),
    payTo: who.publicKey(),
    owed: toUnits("100"),
    paid: 0n,
  })),
);
const wasm = await Bun.file(at("second_round.wasm")).bytes();
const terms = { returnTo: lead.publicKey(), notice: 5n, budgetPeriod: 365n * 86_400n };
const { client } = await create(lead, table, wasm, terms);
await waitUntil(read(await client.config()).locks_at);
const from = lead.publicKey();
await send(client.deposit({ from, asset: contractId(mock), amount: toUnits("400") }));
await send(client.top_up({ from, amount: toUnits("10") }));

const contract = client.options.contractId;
await Bun.write(at("unfinished.json"), `${JSON.stringify({ contract }, null, 2)}\n`);
await Bun.write(at("unfinished-table.json"), toJson(table));
console.log(contractLink(contract));

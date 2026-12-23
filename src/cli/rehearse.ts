import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { fromUnits } from "../lib/debts";
import { parseTable, toJson } from "../lib/file";
import { contractId, contractLink, server, submit, waitUntil } from "../lib/network";
import { create, deliver, send, toPools } from "../lib/repayment";
import { run } from "./run";

const file = (path: string) => new URL(`../../${path}`, import.meta.url);

/** A transaction holds at most 20 signatures: one sender and 19 new people. */
const PEOPLE_PER_TX = 19;
const SENDERS = 10;

/** Repays the real BLND amounts in MOCK money to throwaway accounts, over two deposits. */
run("bun run rehearse", 0, async () => {
  const [comet] = parseTable(await Bun.file(file("data/comet/table.json")).text()).assets;
  if (!comet) throw new Error("The Comet table is empty");
  const lead = Keypair.random();
  const issuer = Keypair.random();
  const mock = new Asset("MOCK", issuer.publicKey());
  const people = comet.rows.map(() => Keypair.random());
  const senders = Array.from({ length: SENDERS }, () => Keypair.random());

  console.log(`Creating ${people.length} throwaway accounts`);
  await server.fundAddress(lead.publicKey());
  await submit(
    lead,
    [issuer, ...senders].map((key) =>
      Operation.createAccount({ destination: key.publicKey(), startingBalance: "200" }),
    ),
  );
  await Promise.all(
    senders.map(async (sender, first) => {
      for (let i = first * PEOPLE_PER_TX; i < people.length; i += SENDERS * PEOPLE_PER_TX) {
        const group = people.slice(i, i + PEOPLE_PER_TX);
        await submit(
          sender,
          group.flatMap((key) => [
            Operation.createAccount({ destination: key.publicKey(), startingBalance: "2" }),
            Operation.changeTrust({ asset: mock, source: key.publicKey() }),
          ]),
          group,
        );
      }
    }),
  );

  const left = comet.rows.reduce((sum, row) => sum + row.owed - row.prior, 0n);
  await submit(
    lead,
    [
      Operation.changeTrust({ asset: mock }),
      Operation.payment({
        asset: mock,
        amount: fromUnits(left),
        destination: lead.publicKey(),
        source: issuer.publicKey(),
      }),
    ],
    [issuer],
  );
  await submit(lead, [Operation.createStellarAssetContract({ asset: mock })]);

  const table = {
    name: "Comet-size rehearsal (MOCK money, throwaway accounts)",
    network: "testnet" as const,
    sources: ["The BLND amounts in data/comet/table.json"],
    excluded: [],
    assets: [
      {
        ...comet,
        asset: `MOCK:${issuer.publicKey()}`,
        rows: comet.rows.map((row, i) => {
          const address = people[i]?.publicKey() ?? "";
          return { ...row, claimant: address, payTo: address };
        }),
      },
    ],
  };
  const wasm = await Bun.file(file("deployments/second_round.wasm")).bytes();
  const { client } = await create(lead, table, wasm, {
    returnTo: lead.publicKey(),
    notice: 20n,
    budgetPeriod: 86_400n,
  });
  const contract = client.options.contractId;
  console.log(contractLink(contract));
  await waitUntil((await client.config()).result.locks_at);

  const [pool] = toPools(table);
  if (!pool) throw new Error("No asset");
  const transactions: { step: string; hash: string }[] = [];
  for (const [i, amount] of [left / 4n, left - left / 4n].entries()) {
    const asset = contractId(mock);
    const deposit = await send(client.deposit({ from: lead.publicKey(), asset, amount }));
    transactions.push({ step: `Round ${i + 1} deposit`, hash: deposit.hash });
    const started = performance.now();
    const sent = (await deliver(client, pool)).filter((d) => d.hash);
    for (const { hash = "" } of sent) transactions.push({ step: `Round ${i + 1} delivery`, hash });
    const paid = fromUnits(sent.reduce((sum, d) => sum + d.paid, 0n));
    const seconds = Math.round((performance.now() - started) / 1000);
    console.log(`Paid ${paid} MOCK in ${sent.length} transactions, ${seconds} s`);
  }

  const record = { date: new Date().toISOString(), contract, transactions };
  await Bun.write(file("deployments/comet-size.json"), `${JSON.stringify(record, null, 2)}\n`);
  await Bun.write(file("deployments/comet-size-table.json"), toJson(table));
  console.log("Saved. bun run verify counts who was paid what, from the ledger.");
});

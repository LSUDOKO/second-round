import { fromUnits } from "../lib/debts";
import { hashOf, parseTable, toAsset } from "../lib/file";
import { contractId, contractLink, HORIZON_URL, server } from "../lib/network";
import { connect } from "../lib/repayment";
import { buildTable } from "../lib/table";
import { shares } from "../reference/calculator";
import { run } from "./run";

const at = (name: string) => Bun.file(new URL(`../../deployments/${name}`, import.meta.url));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

async function succeeded(hash: string): Promise<boolean> {
  const response = await fetch(`${HORIZON_URL}/transactions/${hash}`);
  const { successful } = (await response.json()) as { successful?: boolean };
  return successful === true;
}

/**
 * Checks the published testnet repayment against this repository, and changes nothing.
 * It reads contract state and Horizon, because the public RPC forgets transactions in a week.
 */
run("bun run verify", 0, async () => {
  let failed = 0;
  const check = (claim: string, ok: boolean, detail = "") => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${claim}${detail && `  (${detail})`}`);
  };

  const saved: { contract: string; transactions: { step: string; hash: string }[] } =
    await at("testnet.json").json();
  const tableText = await at("testnet-table.json").text();
  const file = parseTable(tableText);
  const client = connect(saved.contract);
  console.log(`${contractLink(saved.contract)}\n`);

  const code = await server.getContractWasmByContractId(saved.contract);
  const committed = hashOf(await at("second_round.wasm").bytes());
  check("The deployed code is the committed wasm", hex(hashOf(code)) === hex(committed));

  const config = (await client.config()).result;
  const now = BigInt((await server.getLatestLedger()).closeTime);
  check("The table is locked for good", !config.cancelled && now >= config.locks_at);
  check(
    "The table file is the one the contract names",
    hex(config.file_hash) === hex(hashOf(tableText)),
    `sha256 ${hex(config.file_hash).slice(0, 16)}...`,
  );

  for (const { asset, rows } of file.assets) {
    const token = contractId(toAsset(asset));
    const { table } = buildTable(rows);
    const [onChain, pool] = (await client.asset({ asset: token })).result;
    check(
      "The rows add up to the published root and totals",
      hex(onChain.root) === hex(table.root) &&
        onChain.owed === table.owed &&
        onChain.catch_up === table.catchUp,
    );
    check(
      "All money received was paid out",
      pool.counted > 0n && pool.counted === pool.delivered,
      `${fromUnits(pool.delivered)} of ${fromUnits(pool.counted)}`,
    );
    const expected = shares(JSON.parse(tableText), asset, pool.counted);
    const paid = await Promise.all(
      rows.map(async (_, row) => (await client.paid({ asset: token, row })).result),
    );
    check(
      "Each person got what a separate calculator says",
      paid.every((amount, i) => amount === expected[i]),
      paid.map(fromUnits).join(", "),
    );
  }

  for (const { step, hash } of saved.transactions) {
    check(step, await succeeded(hash), hash.slice(0, 16));
  }

  const size: {
    contract: string;
    people: number;
    rounds: { paid: string; transactions: string[] }[];
  } = await at("comet-size.json").json();
  console.log(`\nAt the size of the Comet incident: ${contractLink(size.contract)}\n`);
  for (const [i, { paid, transactions }] of size.rounds.entries()) {
    const results = await Promise.all(transactions.map(succeeded));
    check(
      `Round ${i + 1} paid ${size.people} people`,
      results.every(Boolean),
      `${paid} MOCK in ${transactions.length} transactions`,
    );
  }
  console.log(failed ? `\n${failed} checks failed` : "\nEverything matches");
  return failed === 0;
});

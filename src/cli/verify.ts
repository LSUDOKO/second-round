import { wrongTotals } from "../lib/audit";
import { findSigned, parseMessage, USDC } from "../lib/bridge";
import { fromUnits, toUnits } from "../lib/debts";
import { hashOf, parseTable, toAsset } from "../lib/file";
import { contractId, contractLink, horizon, server } from "../lib/network";
import { connect, toPools } from "../lib/repayment";
import { buildTable } from "../lib/table";
import { shares } from "../reference/calculator";
import { run } from "./run";

/** A run saved by `bun run demo --save` or `bun run rehearse`. */
type Saved = { contract: string; transactions: { step: string; hash: string }[] };
type Transfer = { asset: string; from: string; to: string; amount: bigint };

const at = (name: string) => Bun.file(new URL(`../../deployments/${name}`, import.meta.url));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** Every token transfer in a transaction, as the ledger recorded it. Undefined if it failed. */
async function transfers(hash: string): Promise<Transfer[] | undefined> {
  const page = await horizon<{
    _embedded: {
      records: {
        transaction_successful: boolean;
        asset_balance_changes?: Record<string, string>[];
      }[];
    };
  }>(`/transactions/${hash}/operations?limit=200`);
  const operations = page._embedded.records;
  if (operations.length === 0 || !operations.every((o) => o.transaction_successful))
    return undefined;
  return operations.flatMap((o) =>
    (o.asset_balance_changes ?? []).map((change) => ({
      asset: change.asset_code ? `${change.asset_code}:${change.asset_issuer}` : "native",
      from: change.from ?? "",
      to: change.to ?? "",
      amount: toUnits(change.amount ?? "0"),
    })),
  );
}

/**
 * Checks the saved testnet runs against this repository, and changes nothing.
 * It reads contract state and Horizon, because the public RPC forgets transactions in a week.
 */
run("bun run verify", 0, async () => {
  let failed = 0;
  const check = (claim: string, ok: boolean, detail = "") => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${claim}${detail && `  (${detail})`}`);
  };
  const wasm = hex(hashOf(await at("second_round.wasm").bytes()));

  const { contract: objections } = await at("objections.json").json();
  const theirs = hex(hashOf(await server.getContractWasmByContractId(objections)));
  const ours = hex(hashOf(await at("objections.wasm").bytes()));
  check("The objections contract runs the committed wasm", theirs === ours, objections);

  for (const name of ["testnet", "comet-size"]) {
    const saved: Saved = await at(`${name}.json`).json();
    const tableText = await at(`${name}-table.json`).text();
    const file = parseTable(tableText);
    const client = connect(saved.contract);
    console.log(`\n${file.name}\n${contractLink(saved.contract)}\n`);

    const code = await server.getContractWasmByContractId(saved.contract);
    check("The deployed code is the committed wasm", hex(hashOf(code)) === wasm);
    const config = (await client.config()).result;
    const now = BigInt((await server.getLatestLedger()).closeTime);
    check("The table is locked for good", !config.cancelled && now >= config.locks_at);
    check(
      "The table file is the one the contract names",
      hex(config.file_hash) === hex(hashOf(tableText)),
      `sha256 ${hex(config.file_hash).slice(0, 16)}...`,
    );

    check(
      "The table file lists every asset the contract repays",
      `${config.assets}` === `${toPools(file).map(({ asset }) => asset)}`,
    );

    const onLedger: Transfer[] = [];
    for (const step of new Set(saved.transactions.map((t) => t.step))) {
      const hashes = saved.transactions.filter((t) => t.step === step).map((t) => t.hash);
      const found = await Promise.all(hashes.map(transfers));
      const paid = found.flatMap((all) => all ?? []).filter((t) => t.from === saved.contract);
      onLedger.push(...paid);
      const people = new Set(paid.map((t) => t.to)).size;
      const reached = people ? `, ${people} ${people === 1 ? "person" : "people"} paid` : "";
      const count = `${hashes.length} transaction${hashes.length === 1 ? "" : "s"}`;
      check(step, found.every(Boolean), `${count}${reached}`);
    }

    for (const { asset, rows } of file.assets) {
      const { table } = buildTable(rows);
      const [totals, pool] = (await client.asset({ asset: contractId(toAsset(asset)) })).result;
      check(
        "The rows add up to the published root and totals",
        hex(totals.root) === hex(table.root) &&
          totals.owed === table.owed &&
          totals.catch_up === table.catchUp,
      );
      check(
        "All money received was paid out",
        pool.counted > 0n && pool.counted === pool.delivered,
        `${fromUnits(pool.delivered)} of ${fromUnits(pool.counted)}`,
      );
      const got = new Map<string, bigint>();
      for (const { to, amount } of onLedger.filter((t) => t.asset === asset)) {
        got.set(to, (got.get(to) ?? 0n) + amount);
      }
      const expected = shares(JSON.parse(tableText), asset, pool.counted);
      const wrong = wrongTotals(rows, expected, got);
      check(
        "The ledger's transfers are what a separate calculator says",
        wrong.length === 0,
        wrong.length ? `wrong for ${wrong.map((w) => w.address)}` : `${got.size} addresses paid`,
      );
    }
  }
  // This repayment stays open, so later money may have arrived too. Only the saved return is checked.
  const { contract, burn, mint, transactions }: Saved & { burn: string; mint: string } =
    await at("cross-chain.json").json();
  const table = await at("cross-chain-table.json").text();
  console.log(`\nUSDC that came back from Arc Testnet\n${contractLink(contract)}\n`);
  const code = hex(hashOf(await server.getContractWasmByContractId(contract)));
  check("The deployed code is the committed wasm", code === wasm);
  const { file_hash } = (await connect(contract).config()).result;
  check("The table file is the one the contract names", hex(file_hash) === hex(hashOf(table)));
  const signed = await findSigned(26, burn);
  const crossing = signed && parseMessage(signed.message);
  check(
    "Circle signed that the burned USDC goes to this repayment",
    crossing?.to === contract,
    burn,
  );
  const minted = (await transfers(mint))?.find((t) => t.to === contract && t.asset === USDC);
  check(
    "The same amount was minted into it on Stellar",
    minted !== undefined && minted.amount === crossing?.amount,
    minted && `${fromUnits(minted.amount)} USDC`,
  );
  // The last transaction paid out this return, and nothing had been paid before it.
  const paid = (await transfers(transactions.at(-1)?.hash ?? ""))?.filter(
    (t) => t.from === contract && t.asset === USDC,
  );
  const people = parseTable(table).assets.flatMap(({ asset, rows }) =>
    asset === USDC ? rows : [],
  );
  const expected = shares(JSON.parse(table), USDC, minted?.amount ?? 0n);
  const got = new Map<string, bigint>();
  for (const { to, amount } of paid ?? []) got.set(to, (got.get(to) ?? 0n) + amount);
  const wrong = wrongTotals(people, expected, got);
  check(
    "It was paid out as a separate calculator says",
    got.size > 0 && wrong.length === 0,
    wrong.length
      ? `wrong for ${wrong.map((w) => w.address)}`
      : people.map(({ payTo }) => fromUnits(got.get(payTo) ?? 0n)).join(", "),
  );
  console.log(failed ? `\n${failed} checks failed` : "\nEverything matches");
  return failed === 0;
});

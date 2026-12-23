import { parseArgs } from "node:util";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { fromUnits, toUnits } from "../lib/debts";
import { hashOf, parseTable, TableError, toAsset } from "../lib/file";
import { contractId, contractLink, txLink } from "../lib/network";
import { commitment, connect, create, deliver, send, toPools } from "../lib/repayment";
import { run } from "./run";

const USAGE = `bun run repay <command>

  create  <table.json> [--notice <hours>] [--budget <days>] [--return-to <address>]
  replace <contract> <table.json>    before it locks; restarts the notice period
  cancel  <contract>                 before it locks; cannot be undone
  deposit <contract> <asset> <amount>
  top-up  <contract> <xlm>
  deliver <contract> <table.json>
  status  <contract> <table.json>

Testnet only. Every command except status needs SECOND_ROUND_SECRET, the key that signs and pays.
Only the key that created a repayment can replace or cancel it.
The table comes from bun run build-table. Anyone can deposit, top up and deliver.`;

const HOUR = 3600;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    notice: { type: "string", default: "72" },
    budget: { type: "string", default: "180" },
    "return-to": { type: "string" },
  },
});

function signer(): Keypair {
  const secret = process.env.SECOND_ROUND_SECRET;
  if (!secret) throw new TableError("Set SECOND_ROUND_SECRET to a testnet secret key.");
  try {
    return Keypair.fromSecret(secret);
  } catch {
    throw new TableError("SECOND_ROUND_SECRET is not a Stellar secret key.");
  }
}

function seconds(text: string, unit: number): bigint {
  const count = Math.round(Number(text) * unit);
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new TableError(`"${text}" is not a length of time.`);
  }
  return BigInt(count);
}

async function readTable(path = "") {
  const table = parseTable(await Bun.file(path).text());
  if (table.network !== "testnet") throw new TableError("Only testnet tables can be repaid here.");
  return table;
}

function open(contract = "", key?: Keypair) {
  if (!StrKey.isValidContract(contract)) {
    throw new TableError(`"${contract}" is not a contract address. It starts with C.`);
  }
  return connect(contract, key);
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async create([path]) {
    const lead = signer();
    const wasm = new URL("../../deployments/second_round.wasm", import.meta.url);
    const { client, hash } = await create(
      lead,
      await readTable(path),
      await Bun.file(wasm).bytes(),
      {
        returnTo: values["return-to"] ?? lead.publicKey(),
        notice: seconds(values.notice, HOUR),
        budgetPeriod: seconds(values.budget, 24 * HOUR),
      },
    );
    const { locks_at } = (await client.config()).result;
    console.log(`Created ${contractLink(client.options.contractId)}\n${txLink(hash)}`);
    console.log(
      `Publish the table file now. It locks at ${new Date(Number(locks_at) * 1000).toISOString()}`,
    );
  },

  async replace([contract, path]) {
    const client = open(contract, signer());
    const { hash } = await send(client.replace_table(commitment(await readTable(path))));
    console.log(`Replaced. The notice period starts again\n${txLink(hash)}`);
  },

  async cancel([contract]) {
    const { hash } = await send(open(contract, signer()).cancel());
    console.log(`Cancelled\n${txLink(hash)}`);
  },

  async deposit([contract, asset = "", amount = ""]) {
    const from = signer();
    const { hash, result } = await send(
      open(contract, from).deposit({
        from: from.publicKey(),
        asset: contractId(toAsset(asset)),
        amount: toUnits(amount),
      }),
    );
    console.log(`Deposited ${fromUnits(result)}\n${txLink(hash)}`);
  },

  async "top-up"([contract, amount = ""]) {
    const from = signer();
    const { hash } = await send(
      open(contract, from).top_up({ from: from.publicKey(), amount: toUnits(amount) }),
    );
    console.log(`Added ${amount} XLM for accounts and trustlines\n${txLink(hash)}`);
  },

  async deliver([contract, path]) {
    const client = open(contract, signer());
    const table = await readTable(path);
    for (const [i, pool] of toPools(table).entries()) {
      console.log(table.assets[i]?.asset);
      for (const { hash, paid, skipped } of await deliver(client, pool)) {
        if (!hash && !skipped.length) console.log("  nothing is due");
        if (hash) console.log(`  paid ${fromUnits(paid)}  ${txLink(hash)}`);
        for (const { row, code } of skipped) {
          console.log(`  could not pay ${pool.rows[row]?.payTo} (token error ${code})`);
        }
      }
    }
  },

  async status([contract, path = ""]) {
    const client = open(contract);
    const table = await readTable(path);
    const { cancelled, file_hash, locks_at } = (await client.config()).result;
    const published = Buffer.from(file_hash).equals(hashOf(await Bun.file(path).text()));
    console.log(`This table file is ${published ? "" : "NOT "}the one the contract names`);
    const lock = new Date(Number(locks_at) * 1000);
    const state = lock > new Date() ? "Can still change until" : "Locked since";
    console.log(cancelled ? "Cancelled" : `${state} ${lock.toISOString()}`);
    for (const [i, { asset }] of toPools(table).entries()) {
      const [totals, pool] = (await client.asset({ asset })).result;
      console.log(`${table.assets[i]?.asset}
  owed when published  ${fromUnits(totals.owed)}
  received             ${fromUnits(pool.counted)}
  paid out             ${fromUnits(pool.delivered)}`);
    }
    console.log(`XLM for accounts and trustlines  ${fromUnits((await client.budget()).result)}`);
  },
};

const [name = "", ...args] = positionals;
const command = commands[name];
if (!command) {
  console.error(`Usage: ${USAGE}`);
  process.exit(2);
}
await run(USAGE, "any", () => command(args));

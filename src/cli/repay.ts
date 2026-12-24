import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { audit } from "../lib/audit";
import { fromUnits, toUnits } from "../lib/debts";
import { explain, UserError } from "../lib/errors";
import { hashOf, parseTable, TableError, toAsset, toJson } from "../lib/file";
import { contractId, contractLink, SITE_URL, sleep, submit, txLink } from "../lib/network";
import { answer, readObjections } from "../lib/objections";
import { renew } from "../lib/renew";
import {
  checkCode,
  checkRepayment,
  claimAll,
  commitment,
  connect,
  create,
  deliver,
  type Payer,
  send,
  toPools,
} from "../lib/repayment";
import { countArrived, readReceipt, returnAddress } from "../lib/returns";
import { checkSafety, warnings } from "../lib/safety";
import { shareTable, sponsored } from "../lib/shared";
import { readState, sendWaiting } from "../lib/state";
import { signWith } from "../lib/story";
import { plain, run } from "./run";

const USAGE = `bun run repay <command>

  create  <table.json> [--notice <hours>] [--budget <days>] [--return-to <address>]
  replace <contract> <table.json>    before it locks; restarts the notice period
  cancel  <contract>                 before it locks; cannot be undone
  deposit <contract> <asset> <amount>
  top-up  <contract> <xlm>
  deliver <contract> <table.json>
  watch   <contract> <table.json> [--every <seconds>]
                                     delivers whenever money or a trustline arrives
  claim   <contract> <table.json> [--max-xlm <xlm>]
  count   <contract> <asset>         adds tokens that were sent straight to the contract
  end-budget <contract>              after the budget period; returns the XLM that is left
  status  <contract> <table.json>
  objections <contract>              what people said about the table before it locked
  answer  <contract> <number> <text> reply to an objection
  return-address <contract> <name>   the address to give one source, such as an exchange
  receipt <contract> <table.json> <transaction>
                                     whose share that money raised
  renew   <contract> <table.json>    keeps the payment records for another 180 days
  audit   <contract> <table.json>    compares the contract with the ledger's own transfers
  share   <contract> <table.json>    keeps the table online, so that a link is enough to claim

Testnet only. Most commands need SECOND_ROUND_SECRET, the key that signs and pays. status, audit, share,
return-address, receipt and objections need no key. deliver and watch let our fee service pay if there is none.
Only the key that created a repayment can replace or cancel it.
claim also needs SECOND_ROUND_PAYEE_SECRET, the key of the person who is owed. Their account does
not have to exist. The other key sends the transaction and pays its fee.
The table comes from bun run build-table. Anyone can deposit, top up, deliver and count.`;

const HOUR = 3600;
const WASM = new URL("../../deployments/second_round.wasm", import.meta.url);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    notice: { type: "string", default: "72" },
    budget: { type: "string", default: "180" },
    every: { type: "string", default: "60" },
    "return-to": { type: "string" },
    "max-xlm": { type: "string", default: "5" },
  },
});

function signer(name = "SECOND_ROUND_SECRET"): Keypair {
  const secret = process.env[name];
  if (!secret) throw new TableError(`Set ${name} to a testnet secret key.`);
  try {
    return Keypair.fromSecret(secret);
  } catch {
    throw new TableError(`${name} is not a Stellar secret key.`);
  }
}

/** The key that is set, or our service. Nobody has to sign a delivery. */
function whoPays(): Payer {
  if (!process.env.SECOND_ROUND_SECRET) return sponsored(SITE_URL);
  const key = signer();
  return (call) => submit(key, [call]);
}

function seconds(text: string, unit: number): bigint {
  const count = Math.round(Number(text) * unit);
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new TableError(`"${text}" is not a length of time.`);
  }
  return BigInt(count);
}

async function readTable(path = "") {
  const text = await Bun.file(path).text();
  const table = parseTable(text);
  // The contract stores the hash of this file, so it must be exactly what build-table writes.
  if (toJson(table) !== text) throw new TableError(`${path} was edited. Run build-table again.`);
  if (table.network !== "testnet") throw new TableError("Only testnet tables can be repaid here.");
  return table;
}

/** Checks the code first. A signature also covers what a hostile contract does inside the call. */
async function open(contract = "", key?: Keypair) {
  await checkCode(contract, await Bun.file(WASM).bytes());
  return connect(contract, key);
}

const ARRIVED = {
  counted: "Counted. It raised what these people get:",
  budget: "It helps people open accounts and trustlines",
  arrived: "Not counted yet. Anyone can run: repay count",
  old: "The network no longer says when it was counted, because that was over a week ago",
};

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async create([path]) {
    const lead = signer();
    const table = await readTable(path);
    const safety = await checkSafety(table);
    for (const warning of warnings(safety)) console.log(`WARNING  ${warning}`);
    console.log(`Add at most ${fromUnits(safety.help.xlm)} XLM with top-up once it is locked\n`);
    const { client, hash } = await create(lead, table, await Bun.file(WASM).bytes(), {
      returnTo: values["return-to"] ?? lead.publicKey(),
      notice: seconds(values.notice, HOUR),
      budgetPeriod: seconds(values.budget, 24 * HOUR),
    });
    const { locks_at } = (await client.config()).result;
    console.log(`Created ${contractLink(client.options.contractId)}\n${txLink(hash)}`);
    console.log(
      `Publish the table file now, or let "repay share" do it. It locks at ${new Date(Number(locks_at) * 1000).toISOString()}`,
    );
  },

  async replace([contract, path]) {
    const client = await open(contract, signer());
    const { hash } = await send(client.replace_table(commitment(await readTable(path))));
    console.log(`Replaced. The notice period starts again\n${txLink(hash)}`);
  },

  async cancel([contract]) {
    const { hash } = await send((await open(contract, signer())).cancel());
    console.log(`Cancelled\n${txLink(hash)}`);
  },

  async deposit([contract = "", asset = "", amount = ""]) {
    const from = signer();
    const repayment = await open(contract, from);
    const { hash, result } = await send(
      repayment.deposit({
        from: from.publicKey(),
        asset: contractId(toAsset(asset)),
        amount: toUnits(amount),
      }),
    );
    console.log(`Deposited ${fromUnits(result)}\n${txLink(hash)}`);
  },

  async "top-up"([contract = "", amount = ""]) {
    const from = signer();
    const repayment = await open(contract, from);
    const { hash } = await send(
      repayment.top_up({ from: from.publicKey(), amount: toUnits(amount) }),
    );
    console.log(`Added ${amount} XLM for accounts and trustlines\n${txLink(hash)}`);
  },

  async deliver([contract, path]) {
    const client = await open(contract);
    const payer = whoPays();
    const table = await readTable(path);
    for (const [i, pool] of toPools(table).entries()) {
      console.log(table.assets[i]?.asset);
      for (const { hash, paid, skipped } of await deliver(client, pool, undefined, payer)) {
        if (!hash && !skipped.length) console.log("  nothing is due");
        if (hash) console.log(`  paid ${fromUnits(paid)}  ${txLink(hash)}`);
        for (const { row, code } of skipped) {
          console.log(`  could not pay ${pool.rows[row]?.payTo} (token error ${code})`);
        }
      }
    }
  },

  async watch([contract = "", path]) {
    await open(contract);
    const table = await readTable(path);
    const every = Number(seconds(values.every, 1)) * 1000;
    const payer = whoPays();
    console.log("Watching. Press Ctrl+C to stop");
    for (;;) {
      try {
        for (const { asset, hash } of await countArrived(contract, table, payer)) {
          console.log(`Counted ${asset.split(":")[0]} that was sent here  ${txLink(hash)}`);
        }
        for (const { asset, hash, paid } of await sendWaiting(contract, table, payer)) {
          console.log(`Paid ${fromUnits(paid)} ${asset.split(":")[0]}  ${txLink(hash)}`);
        }
      } catch (error) {
        // The network may be back at the next look. Anything else needs a person.
        const known = explain(error);
        if (!(known instanceof UserError)) throw error;
        console.log(known.message);
      }
      await sleep(every);
    }
  },

  async claim([contract = "", path = ""]) {
    const payee = signer("SECOND_ROUND_PAYEE_SECRET");
    const wasm = await Bun.file(WASM).bytes();
    const { table } = await checkRepayment(contract, await Bun.file(path).text(), wasm);
    const claims = await claimAll(
      connect(contract, signer()),
      toPools(table),
      payee.publicKey(),
      signWith(payee),
      toUnits(values["max-xlm"]),
    );
    for (const one of claims) {
      if ("refused" in one) console.log(`${one.assets}: ${one.refused.message}`);
      else {
        console.log(`Paid ${payee.publicKey()}, using ${fromUnits(one.xlm)} XLM of the budget`);
        console.log(txLink(one.hash));
      }
    }
  },

  async count([contract, asset = ""]) {
    const repayment = await open(contract, signer());
    const { hash, result } = await send(repayment.count({ asset: contractId(toAsset(asset)) }));
    console.log(`Added ${fromUnits(result)}\n${txLink(hash)}`);
  },

  async "end-budget"([contract]) {
    const { hash } = await send((await open(contract, signer())).end_budget());
    console.log(`Returned the XLM that was left\n${txLink(hash)}`);
  },

  async share([contract = "", path = ""]) {
    await shareTable(contract, await Bun.file(path).text(), SITE_URL);
    console.log(`Anyone can now claim at\n${SITE_URL}/claim/?contract=${contract}`);
  },

  async objections([contract = ""]) {
    const { locksAt, cancelled, made } = await readObjections(contract);
    const until = locksAt.toISOString();
    if (cancelled) console.log("This repayment was cancelled");
    else if (locksAt > new Date()) console.log(`People can object until ${until}`);
    else console.log(`Locked since ${until}`);
    for (const { number, who, text, answer, current, withdrawn } of made) {
      const about = `${current ? "" : ", about an earlier table"}${withdrawn ? ", withdrawn" : ""}`;
      console.log(`\n${number}  ${who}${about}\n   ${plain(text)}`);
      if (answer) console.log(`   Answer: ${plain(answer)}`);
    }
  },

  async answer([contract = "", number = "", ...words]) {
    if (!/^\d+$/.test(number)) throw new TableError("Give the number that `objections` shows.");
    await open(contract); // The objections contract calls the repayment, under the lead's signature.
    const { hash } = await answer(signer(), contract, Number(number), words.join(" "));
    console.log(`Answered  ${txLink(hash)}`);
  },

  async "return-address"([contract = "", ...name]) {
    await open(contract);
    console.log(returnAddress(contract, name.join(" ")));
  },

  async receipt([contract = "", path, transaction = ""]) {
    for (const one of await readReceipt(contract, await readTable(path), transaction)) {
      const mark = one.source === undefined ? "" : `, marked ${one.source}`;
      const code = one.asset.split(":")[0];
      console.log(`${one.at}  ${fromUnits(one.amount)} ${code} from ${one.from}${mark}`);
      console.log(`  ${ARRIVED[one.state]}`);
      for (const { payTo, amount } of one.shares) console.log(`  ${payTo}  ${fromUnits(amount)}`);
    }
  },

  async renew([contract = "", path]) {
    const table = await readTable(path);
    const wasm = await Bun.file(WASM).bytes();
    const { hashes, until } = await renew(contract, table, wasm, signer());
    console.log(`Every record is kept until about ${until.toISOString().slice(0, 10)}`);
    for (const hash of hashes) console.log(txLink(hash));
  },

  async audit([contract = "", path = ""]) {
    const text = await Bun.file(path).text();
    const { findings, transfers } = await audit(contract, text, await Bun.file(WASM).bytes());
    for (const { claim, ok, detail } of findings) {
      console.log(`${ok ? "PASS" : "FAIL"}  ${claim}  (${detail})`);
    }
    for (const { from, amount, asset, hash } of transfers.filter((one) => one.to === contract)) {
      console.log(
        `Received ${fromUnits(amount)} ${asset.split(":")[0]} from ${from}  ${txLink(hash)}`,
      );
    }
    if (findings.some(({ ok }) => !ok)) throw new TableError("This repayment is not in order.");
  },

  async status([contract = "", path = ""]) {
    const client = await open(contract);
    const table = await readTable(path);
    const { cancelled, file_hash, locks_at } = (await client.config()).result;
    const published = Buffer.from(file_hash).equals(hashOf(await Bun.file(path).text()));
    console.log(`This table file is ${published ? "" : "NOT "}the one the contract names`);
    const lock = new Date(Number(locks_at) * 1000);
    const state = lock > new Date() ? "Can still change until" : "Locked since";
    console.log(cancelled ? "Cancelled" : `${state} ${lock.toISOString()}`);
    for (const [i, { owed, counted, delivered, waiting }] of (
      await readState(contract, table)
    ).entries()) {
      console.log(`${table.assets[i]?.asset}
  owed when published  ${fromUnits(owed)}
  received             ${fromUnits(counted)}
  paid out             ${fromUnits(delivered)}`);
      const ready = waiting.filter(({ block }) => !block);
      if (ready.length) console.log(`  can be sent now      ${ready.length} payments`);
      for (const { payTo, due, block } of waiting) {
        if (block) console.log(`  waiting              ${payTo}  ${fromUnits(due)}  ${block}`);
      }
      if (waiting.some(({ block }) => block)) {
        console.log(`  They can collect it at ${SITE_URL}/claim/?contract=${contract}`);
      }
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

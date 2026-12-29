import { Asset, Contract, Keypair, Operation } from "@stellar/stellar-sdk";
import type { Signer } from "@stellar/stellar-sdk/contract";
import { fromUnits, toTable, toUnits } from "../../src/lib/debts";
import { explain } from "../../src/lib/errors";
import { TableError, toAddress, toAsset, toJson } from "../../src/lib/file";
import { impact } from "../../src/lib/impact";
import {
  contractId,
  horizon,
  server,
  signerOf,
  submit,
  txLink,
  waitUntil,
} from "../../src/lib/network";
import { checkTable, commitment, connect, create, send } from "../../src/lib/repayment";
import { checkSafety, warnings } from "../../src/lib/safety";
import { shareTable } from "../../src/lib/shared";
import { read } from "../check/checker";
import { type Opened, open as openRepayment } from "../repayment/tools";
import { wasm } from "../shared-table";
import { fromJson, type Published } from "../tables";
import { open as wallet } from "../wallet";
import type { LeadWallet } from "../wallets";
import { albedo } from "./albedo";

export { describe } from "../wallet";

export type Lead = Signer;
export type Step = { text: string; link?: string };
export type Say = (step: Step) => void;

/** XLM that a deposit or a top-up leaves in the account, for its reserve and the fees. */
const KEEP = 50_000_000n;

/** Whoever leads the repayment. An address with no account gets one with test XLM. */
export async function lead(name: LeadWallet | undefined, ready: () => Promise<void>) {
  const who: Lead = !name
    ? signerOf(Keypair.random())
    : name === "Albedo"
      ? await albedo(ready)
      : await wallet(name);
  await server.getAccountEntry(who.address).catch(async (error: unknown) => {
    if (!String(error).includes("not found")) throw explain(error);
    await server.fundAddress(who.address);
  });
  return who;
}

/** A table to practise with: three people, a new MOCK asset, and 1000 MOCK for the lead. */
export async function practise(who: Lead, say: Say): Promise<string> {
  const keys = Array.from({ length: 4 }, () => Keypair.random());
  const [issuer, ...people] = keys as [Keypair, ...Keypair[]];
  const mock = new Asset("MOCK", issuer.publicKey());
  await server.fundAddress(issuer.publicKey());
  const { hash } = await submit(
    issuer,
    [
      ...people.map((key) =>
        Operation.createAccount({ destination: key.publicKey(), startingBalance: "5" }),
      ),
      ...[who.address, ...people.map((key) => key.publicKey())].map((source) =>
        Operation.changeTrust({ asset: mock, source }),
      ),
      Operation.payment({ asset: mock, amount: "1000", destination: who.address }),
    ],
    people,
    who,
  );
  say({ text: "Made a MOCK asset and three people, and gave you 1000 MOCK", link: txLink(hash) });
  const asset = `MOCK:${issuer.publicKey()}`;
  const debts = people.map((key, i) => ({
    asset,
    claimant: key.publicKey(),
    payTo: key.publicKey(),
    owed: toUnits("100"),
    paid: toUnits(i < 2 ? "40" : "0"),
  }));
  const incident = {
    name: "Practice repayment (MOCK money)",
    network: "testnet" as const,
    sources: ["Made up by the page that starts a repayment"],
    excluded: [],
    roundOne: { [asset]: { paid: "40", of: "100" } },
  };
  return toJson(toTable(incident, debts));
}

/** Only the exact file that `build-table` or the site wrote, because the contract keeps its hash. */
function exact(text: string) {
  const table = read(text);
  if (toJson(table) !== text) {
    throw new TableError("This table was edited by hand. Build it again from your records.");
  }
  if (table.network !== "testnet") {
    throw new TableError(
      "This table is for the main network. Repayments run on testnet only, so build one for testnet.",
    );
  }
  const names = table.assets.map(({ asset }) => asset);
  if (!names.length || names.length > 8 || new Set(names).size < names.length) {
    throw new TableError("A repayment needs from 1 to 8 different assets.");
  }
  const empty = table.assets.find(({ rows }) => !rows.length);
  if (empty) throw new TableError(`Nobody in this table is still owed ${empty.asset}.`);
  return table;
}

export type Reviewed = { table: Published; warnings: string[]; xlm: bigint };

/** What a lead should know about a table before it is published. */
export async function review(text: string): Promise<Reviewed> {
  const safety = await checkSafety(exact(text));
  return { table: fromJson(text), warnings: warnings(safety), xlm: safety.help.xlm };
}

export type Terms = { returnTo: string; notice: string; days: string };

/** Creates the repayment. The caller keeps its address at once, whatever fails after this. */
export async function begin(who: Lead, text: string, terms: Terms, say: Say): Promise<string> {
  const table = exact(text);
  const days = Number(terms.days);
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
    throw new TableError("The XLM budget can last from 1 to 3650 days.");
  }
  const returnTo = toAddress(terms.returnTo.trim() || who.address);
  for (const { asset } of table.assets) {
    // The contract holds and pays a token through the token's own contract.
    const token = toAsset(asset);
    const { entries } = await server.getLedgerEntries(
      new Contract(contractId(token)).getFootprint(),
    );
    if (entries.length) continue;
    const { hash } = await submit(who, [Operation.createStellarAssetContract({ asset: token })]);
    say({ text: `Made ${token.getCode()} usable by contracts`, link: txLink(hash) });
  }
  const { client, hash } = await create(who, table, await wasm(), {
    returnTo,
    notice: BigInt(terms.notice),
    budgetPeriod: BigInt(days * 24 * 3600),
  });
  say({ text: "Created the repayment", link: txLink(hash) });
  return client.options.contractId;
}

/** Puts the table online, so that a link is enough. Doing it again is safe. */
export const share = shareTable;

export type Running = Opened & { xlm: bigint };

/** A repayment as its lead sees it. The code and the table are checked before anyone signs. */
export async function open(contract: string, text?: string): Promise<Running> {
  const opened = await openRepayment(contract, text);
  const safety = await checkSafety(read(opened.table.text));
  return { ...opened, xlm: safety.help.xlm };
}

/** Says so in plain words if the account does not hold enough, which the token would not. */
async function mustHold({ address }: Lead, asset: string, amount: bigint) {
  type Line = { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string };
  const { balances } = await horizon<{ balances: Line[] }>(`/accounts/${address}`);
  const [code, issuer] = asset.split(":");
  const line = balances.find((one) =>
    issuer ? one.asset_code === code && one.asset_issuer === issuer : one.asset_type === "native",
  );
  const held = toUnits(line?.balance ?? "0") - (issuer ? 0n : KEEP);
  if (held < amount) {
    const most = fromUnits(held > 0n ? held : 0n);
    throw new TableError(
      `${address} can send at most ${most} ${issuer ? code : "XLM, because 5 stay for fees"}.`,
    );
  }
}

const positive = (text: string) => {
  const amount = toUnits(text);
  if (!amount) throw new TableError("Type an amount above 0.");
  return amount;
};

/** Sends recovered money. The contract takes at most what is still owed. */
export async function deposit(contract: string, who: Lead, asset: string, text: string) {
  const amount = positive(text);
  await mustHold(who, asset, amount);
  const client = connect(contract, who);
  await waitUntil((await client.config()).result.locks_at);
  const token = contractId(toAsset(asset));
  return send(client.deposit({ from: who.address, asset: token, amount }));
}

/** Adds XLM that opens accounts and trustlines for people who have none. */
export async function topUp(contract: string, who: Lead, text: string) {
  const amount = positive(text);
  await mustHold(who, "native", amount);
  return send(connect(contract, who).top_up({ from: who.address, amount }));
}

function mustLead(who: Lead, { lead }: Opened) {
  if (who.address !== lead) {
    throw new TableError(
      `Only the lead can do this, and you sign as ${who.address}. Sign with something else.`,
    );
  }
}

export async function cancel(contract: string, who: Lead, opened: Opened) {
  mustLead(who, opened);
  return send(connect(contract, who).cancel());
}

/** Verify the exact bytes that will be committed before asking for any signature. */
export function previewReplacement(current: string, proposed: string) {
  exact(proposed);
  return impact(current, proposed);
}

/** Publishes another table for the same assets, which starts the notice period again. */
export async function replace(contract: string, who: Lead, opened: Opened, text: string) {
  mustLead(who, opened);
  const client = connect(contract, who);
  const { config } = await checkTable(client, opened.table.text);
  if (config.cancelled || config.locks_at !== BigInt(opened.locksAt.getTime() / 1000)) {
    throw new TableError(
      "The repayment changed during review. Reload and compare the files again.",
    );
  }
  return send(client.replace_table(commitment(exact(text))));
}

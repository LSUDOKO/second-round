import { StrKey } from "@stellar/stellar-sdk";
import { readUnclaimed, type Unclaimed } from "../src/comet/unclaimed";
import { fromUnits, toUnits } from "../src/lib/amount";
import { SITE_URL } from "../src/lib/endpoints";
import { hashOf, type TableFile } from "../src/lib/file";
import type { Block } from "../src/lib/receive";
import type { Waiting } from "../src/lib/state";
import type { Storage } from "./patrol";

/** `TELEGRAM_TOKEN` is a secret of the Worker. Without it there are no alerts. */
export type Settings = { TELEGRAM_TOKEN?: string; TELEGRAM_API?: string };

/** One address that one chat asked about, and what that chat was told already. */
type Alert = {
  chat: number;
  address: string;
  /** By repayment and asset, or by balance: the amount, or the days that were left. */
  told: Record<string, string>;
  today?: { day: string; count: number };
};

/** The whole list is one stored value, which may have 2 MB. */
const MOST = 500;
const EACH = 5;
/** Anyone can put an address in a table of their own, so a stranger could cause messages. */
const A_DAY = 3;
/** Payments wait while messages are sent, so each visit sends only a few. */
const A_VISIT = 10;
/** Days before the payer may take a balance back. */
const REMIND = [1, 7, 30];
const DAY = 86_400_000;

const all = async (storage: Storage) => (await storage.get<Alert[]>("alerts")) ?? [];
const drop = async (storage: Storage, chat: number) =>
  storage.put(
    "alerts",
    (await all(storage)).filter((one) => one.chat !== chat),
  );

/** Telegram sends this with each message, so nobody else can speak for it. */
export const secretOf = (token: string) => hashOf(`webhook ${token}`).toHex();

/** Asks Telegram. Its address holds the token, so no error may carry it. */
async function telegram<T>(
  { TELEGRAM_TOKEN, TELEGRAM_API = "https://api.telegram.org" }: Settings,
  method: string,
  body: object,
): Promise<{ status: number; result?: T }> {
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${TELEGRAM_TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
    const { result } = await response.json();
    return { status: response.status, result };
  } catch {
    return { status: 0 };
  }
}

/** The bot's name. The first time with a new token it also tells Telegram where to send messages. */
export async function botName(storage: Storage, settings: Settings): Promise<string | undefined> {
  const { TELEGRAM_TOKEN: token } = settings;
  if (!token) return undefined;
  const secret = secretOf(token);
  const known = await storage.get<{ secret: string; name: string }>("bot");
  if (known?.secret === secret) return known.name;
  const { status, result } = await telegram<{ username: string }>(settings, "getMe", {});
  const hook = result && {
    url: `${SITE_URL}/api/telegram`,
    secret_token: secret,
    allowed_updates: ["message"],
  };
  const set = hook && (await telegram<boolean>(settings, "setWebhook", hook));
  if (!result || !set?.result) {
    console.error(`Telegram refused to set up the bot: ${status} ${set?.status ?? ""}`);
    return undefined;
  }
  await storage.put("bot", { secret, name: result.username });
  return result.username;
}

const short = (address: string) => `${address.slice(0, 6)}...${address.slice(-6)}`;
const day = (date: Date) =>
  new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(date);
const NEVER = "Nobody needs your secret key for this. If someone asks for it, it is a theft.";

const describe = ({ asset, to, amount, takeBackFrom }: Unclaimed) =>
  `${fromUnits(amount)} ${asset.split(":")[0]} from the Comet payout is waiting for ${short(to)} on the main network.${
    takeBackFrom ? ` The payer may take it back from ${day(takeBackFrom)}.` : ""
  }`;
const HOW = `How to collect it: ${SITE_URL}/unclaimed/`;

const HELLO = `I write to you when money is waiting for a Stellar address and you have to do something to get it: from repayments shared at ${SITE_URL}, which run on testnet, and from the Comet payout of October 2026 on the main network.

Send me your address. It starts with G. Send /stop and I forget everything about this chat. This is a hackathon project, not the recovery team.

${NEVER}`;

/** Answers one message. Whatever someone sends, nothing but an address is kept. */
export async function hear(
  storage: Storage,
  chat: number,
  text: string,
  unclaimed: () => Promise<Unclaimed[]> = readUnclaimed,
): Promise<string> {
  const said = text.trim().replace(/^\/start(@\w+)?\s*/, "");
  if (/^\/stop\b/.test(said)) {
    await drop(storage, chat);
    return "I forgot your addresses and will not write again.";
  }
  if (!said) return HELLO;
  const address = said.toUpperCase();
  if (StrKey.isValidEd25519SecretSeed(address)) {
    return "That is a secret key. I did not keep it, but Telegram has it now. Move what it holds to a new address, and delete the message. Your address starts with G.";
  }
  if (!StrKey.isValidEd25519PublicKey(address)) {
    return "That is not a Stellar address. It has 56 letters and numbers, and starts with G.";
  }

  const alerts = await all(storage);
  const mine = alerts.filter((one) => one.chat === chat);
  if (!mine.some((one) => one.address === address)) {
    if (mine.length >= EACH)
      return `I can watch ${EACH} addresses for you. Send /stop to begin again.`;
    if (alerts.length >= MOST) return "I watch as many addresses as I can. Try again another day.";
    await storage.put("alerts", [...alerts, { chat, address, told: {} } satisfies Alert]);
  }
  const start = `I watch ${short(address)} now.`;
  const end = `${NEVER}\n\nSend /stop to end this.`;
  const found = await unclaimed().catch(() => undefined);
  if (!found)
    return `${start} The main network did not answer, so I will look again within a day.\n\n${end}`;
  const theirs = found.filter(({ to }) => to === address).map(describe);
  const now = theirs.length
    ? `${theirs.join("\n\n")}\n\n${HOW}`
    : "Nothing from the Comet payout is waiting for it.";
  return `${start}\n\n${now}\n\n${end}`;
}

const mine = (one: Alert, { chat, address }: Alert) => one.chat === chat && one.address === address;
const today = (one: Alert, day: string) => (one.today?.day === day ? one.today.count : 0);

/** Reads the list again each time, because someone may have written to the bot in between. */
async function change(
  storage: Storage,
  whose: Alert,
  how: (one: Alert) => Alert,
): Promise<Alert[]> {
  const list = await all(storage);
  await storage.put(
    "alerts",
    list.map((one) => (mine(one, whose) ? how(one) : one)),
  );
  return list;
}

/**
 * Sends a message, unless this chat got enough today, and remembers what it said. Returns whether
 * it sent one, or "silent" if Telegram does not answer: then the caller stops, because payments wait.
 */
async function tell(
  storage: Storage,
  settings: Settings,
  whose: Alert,
  about: string,
  value: string,
  text: string,
  most = Number.POSITIVE_INFINITY,
): Promise<boolean | "silent"> {
  const { chat } = whose;
  const day = new Date().toISOString().slice(0, 10);
  const list = await all(storage);
  const theirs = list.filter((one) => one.chat === chat);
  if (!theirs.some((one) => mine(one, whose))) return false; // They wrote /stop just now.
  if (theirs.reduce((sum, one) => sum + today(one, day), 0) >= most) return false;
  // Counted first, so that a send that fails half way cannot repeat for ever.
  await change(storage, whose, (one) => ({
    ...one,
    today: { day, count: today(one, day) + 1 },
  }));
  const { status } = await telegram(settings, "sendMessage", {
    chat_id: chat,
    text,
    link_preview_options: { is_disabled: true },
  });
  if (status === 200) {
    await change(storage, whose, (one) => ({
      ...one,
      told: Object.fromEntries([...Object.entries(one.told), [about, value]].slice(-20)),
    }));
  } else if (status === 403) {
    await drop(storage, chat); // They blocked the bot.
  } else {
    console.error(`Telegram did not take a message: ${status}`);
  }
  return status === 0 || status === 429 || status >= 500 ? "silent" : true;
}

const OPEN =
  "One signature on the page below opens it and collects the money, as long as the repayment has XLM for that.";
const FIX: Record<Block, string> = {
  "no account": `The address has no account yet. ${OPEN}`,
  "no trustline": `The address has no trustline for it yet. ${OPEN}`,
  frozen: "The issuer of the asset has frozen the account. Only the issuer can change that.",
  full: "The trustline's limit is too low. Raise it in your wallet, and the money comes by itself.",
};

/** Whether anyone asked about a person in this table. Most visits end here and cost nothing. */
export async function wanted(storage: Storage, table: TableFile): Promise<boolean> {
  const people = new Set(table.assets.flatMap(({ rows }) => rows.map(({ payTo }) => payTo)));
  return (await all(storage)).some(({ address }) => people.has(address));
}

/** Writes to people whose payment is stuck until they do something, once for each new amount. */
export async function alertWaiting(
  storage: Storage,
  settings: Settings,
  contract: string,
  table: TableFile,
  pools: { waiting: Waiting[] }[],
): Promise<void> {
  let left = A_VISIT;
  for (const [i, { waiting }] of pools.entries()) {
    const { asset = "", rows = [] } = table.assets[i] ?? {};
    const people = new Set(rows.map(({ payTo }) => payTo));
    const about = `${contract} ${i}`;
    for (const one of await all(storage)) {
      if (!people.has(one.address)) continue;
      // One address can stand in several rows.
      const stuck = waiting.filter(({ payTo, block }) => block && payTo === one.address);
      const due = stuck.reduce((sum, row) => sum + row.due, 0n);
      const told = one.told[about];
      if (!due && told) {
        // It arrived. Whatever waits after this is new.
        await change(storage, one, ({ told: { [about]: _, ...told }, ...rest }) => ({
          ...rest,
          told,
        }));
      }
      const [first] = stuck;
      if (!first?.block || due <= toUnits(told ?? "0")) continue;
      // Nothing the lead wrote goes in but the name of the token, because a stranger can be the lead.
      const [code, issuer] = asset.split(":");
      const money = issuer ? `of a token called ${code}, made by ${short(issuer)},` : "XLM";
      const text = `${fromUnits(due)} ${money} is waiting for ${short(one.address)} on testnet. This is test money.\n\n${FIX[first.block]}\n\n${SITE_URL}/claim/?contract=${contract}\n\n${NEVER}`;
      const sent = await tell(storage, settings, one, about, fromUnits(due), text, A_DAY);
      if (sent) left--;
      if (sent === "silent" || !left) return; // The rest are told on the next visit.
    }
  }
}

/** Reminds people before the payer of the Comet payout may take their money back. */
export async function remind(
  storage: Storage,
  settings: Settings,
  unclaimed: () => Promise<Unclaimed[]> = readUnclaimed,
): Promise<void> {
  if (!(await all(storage)).length) return;
  for (const balance of await unclaimed()) {
    const left = Number(balance.takeBackFrom ?? Number.NaN) - Date.now();
    const step = left > 0 && REMIND.find((days) => left <= days * DAY);
    if (!step) continue;
    for (const one of await all(storage)) {
      const last = Number(one.told[balance.id] ?? Number.POSITIVE_INFINITY);
      if (one.address !== balance.to || last <= step) continue;
      const text = `${describe(balance)}\n\n${HOW}\n\n${NEVER}`;
      if ((await tell(storage, settings, one, balance.id, `${step}`, text)) === "silent") return;
    }
  }
}

/**
 * Tells a lead who asked for alerts that people object to the table, once for each new number.
 * After the lock nobody can correct it, so an objection that the lead never saw is lost.
 */
export async function alertObjections(
  storage: Storage,
  settings: Settings,
  contract: string,
  lead: string,
  locksAt: Date,
  count: () => Promise<number>,
): Promise<void> {
  const leads = (await all(storage)).filter(({ address }) => address === lead);
  if (!leads.length) return;
  const open = await count();
  const about = `${contract} objections`;
  for (const one of leads) {
    if (open <= Number(one.told[about] ?? 0)) continue;
    // Not a word of the objection goes in, because anyone can write one.
    const text = `${open === 1 ? "1 person objects" : `${open} people object`} to the table of your repayment ${short(contract)} on testnet, and you have not answered. It locks on ${locksAt.toISOString().slice(0, 16).replace("T", " at ")} UTC. After that nobody can change it.\n\nRead and answer:\n${SITE_URL}/check/?do=object&contract=${contract}\n\n${NEVER}`;
    if ((await tell(storage, settings, one, about, `${open}`, text, A_DAY)) === "silent") return;
  }
}

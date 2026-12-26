import { Keypair } from "@stellar/stellar-sdk";
import { parseTable } from "../../src/lib/file";
import { server } from "../../src/lib/network";
import { type Notice, object, readObjections, withdraw } from "../../src/lib/objections";
import { checkCode } from "../../src/lib/repayment";
import { sponsored } from "../../src/lib/shared";
import { type Person, personWith } from "../../src/lib/story";
import { sharedTable, wasm } from "../shared-table";
import { open as wallet } from "../wallet";
import type { Wallet } from "../wallets";

export { describe } from "../wallet";

export type Opened = Notice & {
  /** Missing if nobody shared the table with this site. */
  table?: { name: string; people: Set<string> };
};

/** What people said about a repayment, after checking that it runs our code. */
export async function open(contract: string): Promise<Opened> {
  await checkCode(contract, await wasm());
  const [notice, table] = await Promise.all([
    readObjections(contract),
    sharedTable(contract).then(parseTable, () => undefined),
  ]);
  if (!table) return notice;
  const rows = table.assets.flatMap((one) => one.rows);
  const people = new Set(rows.flatMap(({ claimant, payTo }) => [claimant, payTo]));
  return { ...notice, table: { name: table.name, people } };
}

/** The visitor's wallet, or a new testnet account that stands in for a victim. */
export async function speaker(name?: Wallet): Promise<Person> {
  if (name) return wallet(name);
  const key = Keypair.random();
  await server.fundAddress(key.publicKey());
  return personWith(key);
}

export const say = (contract: string, who: Person, text: string) =>
  object(contract, who, text, sponsored());

export const settle = (contract: string, who: Person) => withdraw(contract, who, sponsored());

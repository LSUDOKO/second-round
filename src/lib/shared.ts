import { Account, Keypair, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { UserError } from "./errors";
import { TableError } from "./file";
import { PASSPHRASE, sendAgain, server, submit } from "./network";
import type { Payer } from "./repayment";

/** Where published tables are kept. A browser asks the site it is on. */
const at = (site: string, id: string) => `${site}/api/tables/${id}`;

/** A table by the hash the contract stores. The caller must still check it against the contract. */
export async function findTable(hash: Uint8Array, site = ""): Promise<string> {
  const response = await ask(at(site, hash.toHex()));
  if (!response.ok) {
    throw new TableError("Nobody shared this table here. Ask the recovery team for the file.");
  }
  return response.text();
}

/** Puts a table where a link can find it. Only one that the contract names is accepted. */
export async function shareTable(contract: string, text: string, site = ""): Promise<void> {
  const response = await ask(at(site, contract), { method: "PUT", body: text });
  if (response.ok) return;
  const { error } = await response.json().catch(() => ({}));
  throw new TableError(error ?? "The table was not accepted. Try again in a minute.");
}

/**
 * Lets the site's service send a call and pay its fee. If it cannot, a new testnet account from
 * Friendbot does. Either way the people who are paid need no account and no XLM.
 */
export const sponsored =
  (site = ""): Payer =>
  async (call) => {
    const source = new Account(StrKey.encodeEd25519PublicKey(new Uint8Array(32)), "0");
    const tx = new TransactionBuilder(source, { fee: "0", networkPassphrase: PASSPHRASE })
      .addOperation(call)
      .setTimeout(0)
      .build();
    const response = await ask(`${site}/api/fees`, { method: "POST", body: tx.toXDR() });
    const { hash, value, code } = await response.json().catch(() => ({}));
    if (response.ok) return { hash, value: xdr.ScVal.fromXDR(value, "base64") };
    // Only these answers prove that the service sent nothing.
    if ([404, 405, 429, 503].includes(response.status)) {
      const sender = Keypair.random();
      await server.fundAddress(sender.publicKey());
      // Several people can be sending at once, and each try lets one of them through.
      return sendAgain(() => submit(sender, [call]), 6);
    }
    if (code) throw new UserError(code);
    throw new Error(`The fee service answered ${response.status}`);
  };

const ask = (url: string, init?: RequestInit) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch((cause) => {
    throw new UserError("NetworkDown", { cause });
  });

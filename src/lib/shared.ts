import { UserError } from "./errors";
import { TableError } from "./file";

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

const ask = (url: string, init?: RequestInit) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch((cause) => {
    throw new UserError("NetworkDown", { cause });
  });

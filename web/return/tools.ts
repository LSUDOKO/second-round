import { parseTable } from "../../src/lib/file";
import { countArrived, readReceipt, sourceId } from "../../src/lib/returns";
import { sponsored } from "../../src/lib/shared";
import { sharedTable } from "../shared-table";

export { returnAddress, sendTestXlm } from "../../src/lib/returns";
export { describe } from "../wallet";

const tableOf = async (contract: string) => parseTable(await sharedTable(contract));

/** Whose share a transfer raised. If the contract has not noticed the money yet, it is told. */
export async function follow(contract: string, transaction: string) {
  const table = await tableOf(contract);
  const receipt = await readReceipt(contract, table, transaction);
  if (!receipt.some(({ state }) => state === "arrived")) return receipt;
  await countArrived(contract, table, sponsored());
  return readReceipt(contract, table, transaction);
}

/** Whether a transfer carries the number that belongs to this name. */
export const isFrom = (name: string, source?: bigint) =>
  Boolean(name.trim()) && source === sourceId(name);

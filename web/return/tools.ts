import { bringIn, parseMessage, waitForSigned } from "../../src/lib/bridge";
import type { Chain } from "../../src/lib/chains";
import { explain, UserError } from "../../src/lib/errors";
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

export type Crossed = Omit<ReturnType<typeof parseMessage>, "source"> & {
  source: Chain;
  burned: string;
  /** The mint on Stellar. Undefined if someone brought the money in before. */
  transaction?: string;
};

/** Mints USDC that was burned on another chain, into the repayment that the burn names. */
export async function bringHome(
  source: Chain,
  burned: string,
  say: (text: string) => void,
): Promise<Crossed> {
  say("Waiting for Circle's signature. From Arc this takes seconds, and from Base 20 minutes.");
  const signed = await waitForSigned(source, burned);
  const { amount, sender, to } = parseMessage(signed.message);
  const about = { source, burned, amount, sender, to };
  say("Circle signed it. Minting the USDC into the repayment.");
  try {
    return { ...about, transaction: (await bringIn(signed, sponsored())).hash };
  } catch (failure) {
    const error = explain(failure);
    if (error instanceof UserError && error.code === "AlreadyHere") return about;
    throw error;
  }
}

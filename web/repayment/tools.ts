import { audit } from "../../src/lib/audit";
import { toAsset } from "../../src/lib/file";
import { contractId } from "../../src/lib/network";
import { checkRepayment, connect, deliver, read } from "../../src/lib/repayment";
import { sponsored } from "../../src/lib/shared";
import { readState, type Waiting } from "../../src/lib/state";
import { sharedTable, wasm } from "../shared-table";
import { fromJson, type Published } from "../tables";

export { describe } from "../wallet";

export type Opened = {
  lead: string;
  table: Published;
  fileHash: string;
  locksAt: Date;
  cancelled: boolean;
  /** XLM that is left to help people open accounts and trustlines. */
  budget: bigint;
  pools: Awaited<ReturnType<typeof readState>>;
};

/** Checks a repayment the way a claim does, then reads who is still waiting. Without a table file it asks for the one that was shared. */
export async function open(contract: string, given?: string): Promise<Opened> {
  const text = given ?? (await sharedTable(contract));
  const { client, config, table } = await checkRepayment(contract, text, await wasm());
  const [pools, budget] = await Promise.all([readState(contract, table), client.budget()]);
  return {
    lead: `${config.lead}`,
    table: fromJson(text),
    fileHash: config.file_hash.toHex(),
    locksAt: new Date(Number(config.locks_at) * 1000),
    cancelled: config.cancelled,
    budget: read(budget),
    pools,
  };
}

/** Sends one batch of waiting payments. The site's service pays the fee, so nobody signs. */
export async function sendTo(
  contract: string,
  { asset, rows }: Published["assets"][number],
  to: Waiting[],
) {
  const pool = { asset: contractId(toAsset(asset)), rows };
  const [sent] = await deliver(
    connect(contract),
    pool,
    to.map(({ row }) => row),
    sponsored(),
  );
  return { hash: sent?.hash, paid: sent?.paid ?? 0n };
}

export const auditOf = async (contract: string, text: string, progress: (found: number) => void) =>
  audit(contract, text, await wasm(), progress);

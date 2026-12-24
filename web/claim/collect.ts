import { Keypair } from "@stellar/stellar-sdk";
import wasmUrl from "../../deployments/second_round.wasm?url";
import { toUnits } from "../../src/lib/amount";
import { toAsset } from "../../src/lib/file";
import { contractId, server } from "../../src/lib/network";
import type { Account } from "../../src/lib/receive";
import {
  type Claimed,
  checkCode,
  checkRepayment,
  claimAll,
  connect,
  read,
  toPools,
} from "../../src/lib/repayment";
import { due } from "../../src/lib/rule";
import { findTable } from "../../src/lib/shared";
import { readAccount } from "../chain";
import { type Debts, fromJson, short } from "../tables";
import { varial, WalletProblem } from "../wallet";

export { describe } from "../wallet";

/**
 * The most of the shared XLM budget that one claim may use, as in `bun run repay claim`. It covers
 * an account and a trustline for each of the eight assets a repayment can have.
 */
const MAX_XLM = toUnits("5");

export type Mine = {
  debts: Debts;
  index: number;
  now: { counted: bigint; paid: bigint };
  /** What they can collect right now. */
  due: bigint;
  account?: Account;
};

/** The table that a contract names, if someone shared it. `lookUp` checks what comes back. */
export async function sharedTable(contract: string): Promise<string> {
  await checkCode(contract, await wasm());
  return findTable(read(await connect(contract).config()).file_hash);
}

const wasm = async () => new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer());

/** Everything a repayment owes to one address, after the contract and the table are checked. */
export async function lookUp(contract: string, tableText: string, address: string) {
  const { client, config } = await checkRepayment(contract, tableText, await wasm());
  const table = fromJson(tableText);
  const mine = table.assets.flatMap((debts) =>
    debts.rows.flatMap((row, index) =>
      row.payTo === address || row.claimant === address ? [{ debts, index, row }] : [],
    ),
  );
  const found = await Promise.all(
    mine.map(async ({ debts, index, row }): Promise<Mine> => {
      const asset = contractId(toAsset(debts.asset));
      const [totals, paid, account] = await Promise.all([
        client.asset({ asset }),
        client.paid({ asset, row: index }),
        row.payTo.startsWith("G") ? readAccount(row.payTo) : undefined,
      ]);
      const [, { counted }] = read(totals);
      const now = { counted, paid: read(paid) };
      return { debts, index, now, due: due(debts, row, counted) - now.paid, account };
    }),
  );
  return { found, cancelled: config.cancelled };
}

/** Asks Varial to sign for `payTo`, and collects everything that is due to it. */
export async function collect(
  contract: string,
  tableText: string,
  payTo: string,
): Promise<Claimed[]> {
  // Checked again here, so that no path reaches the wallet without it.
  const { table } = await checkRepayment(contract, tableText, await wasm());
  const { address, signAuthEntry } = await varial();
  if (address !== payTo) {
    throw new WalletProblem(
      `Varial is using ${short(address)}, but this money is for ${short(payTo)}. Choose that account in Varial and try again.`,
    );
  }
  // The person may have no account, so someone else must send the transaction. On testnet that is
  // a new account from Friendbot. A real repayment needs a person or a service that pays this fee.
  const sender = Keypair.random();
  await server.fundAddress(sender.publicKey());
  return claimAll(connect(contract, sender), toPools(table), payTo, signAuthEntry, MAX_XLM);
}

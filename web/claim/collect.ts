import { toUnits } from "../../src/lib/amount";
import { toAsset } from "../../src/lib/file";
import { type Transfer, transfersOf } from "../../src/lib/history";
import { contractId } from "../../src/lib/network";
import type { Account } from "../../src/lib/receive";
import {
  type Claimed,
  checkRepayment,
  claimAll,
  connect,
  read,
  toPools,
} from "../../src/lib/repayment";
import { due } from "../../src/lib/rule";
import { sponsored } from "../../src/lib/shared";
import { readAccount } from "../chain";
import { wasm } from "../shared-table";
import { type Debts, fromJson, short } from "../tables";
import { open, WalletProblem } from "../wallet";
import type { Wallet } from "../wallets";

export { sharedTable } from "../shared-table";
export { describe } from "../wallet";

/** The address a wallet is set to. Asking for it signs nothing. */
export const addressIn = async (wallet: Wallet) => (await open(wallet)).address;

/**
 * The most of the shared XLM budget that one claim may use, as in `bun run repay claim`. It covers
 * an account and a trustline for each of the eight assets a repayment can have.
 */
const MAX_XLM = toUnits("5");

/** Each payment the ledger shows from this repayment to one address, oldest first. */
export async function paymentsTo(payTo: string, contract: string): Promise<Transfer[]> {
  const transfers = await transfersOf(payTo, contract);
  return transfers.filter(({ to }) => to === payTo).reverse();
}

export type Mine = {
  debts: Debts;
  index: number;
  now: { counted: bigint; paid: bigint };
  /** What they can collect right now. */
  due: bigint;
  account?: Account;
};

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

/** Asks the wallet to sign for `payTo`, and collects everything that is due to it. */
export async function collect(
  contract: string,
  tableText: string,
  payTo: string,
  wallet: Wallet,
): Promise<Claimed[]> {
  // Checked again here, so that no path reaches the wallet without it.
  const { table } = await checkRepayment(contract, tableText, await wasm());
  const { address, signAuthEntry } = await open(wallet);
  if (address !== payTo) {
    throw new WalletProblem(
      `${wallet} is using ${short(address)}, but this money is for ${short(payTo)}. Choose that account in ${wallet} and try again.`,
    );
  }
  // The person may have no account, so someone else must send the transaction.
  const payer = sponsored();
  return claimAll(connect(contract), toPools(table), payTo, signAuthEntry, MAX_XLM, payer);
}

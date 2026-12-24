import { Networks } from "@stellar/stellar-sdk";
import type { SignAuthEntry, SignTransaction } from "@stellar/stellar-sdk/contract";
import {
  getNetworkDetails,
  isConnected,
  requestAccess,
  signAuthEntry,
  signTransaction,
} from "@stellar/varial-sdk";
import { TableError } from "../src/lib/amount";
import { explain, UserError } from "../src/lib/errors";
import type { Person } from "../src/lib/story";
import { report } from "./report";

/** Something about the wallet that the visitor can put right. */
export class WalletProblem extends Error {}

/** Checks everything that could stop the wallet from signing, before the run starts. */
export async function varial(): Promise<Person> {
  if (!(await isConnected()).isConnected) {
    throw new WalletProblem(
      "Varial is not available in this browser. Install the extension first (docs.varialwallet.com says how), or use a throwaway key.",
    );
  }
  const { address, error } = await requestAccess();
  if (error) throw new WalletProblem("Varial did not share an address, so nothing was started.");
  if (!address.startsWith("G")) {
    throw new WalletProblem("Choose a Varial account whose address starts with G.");
  }
  const { networkPassphrase } = await getNetworkDetails();
  if (networkPassphrase !== Networks.TESTNET) {
    throw new WalletProblem("Varial is on another network. Switch it to Testnet and start again.");
  }
  return {
    address,
    signAuthEntry: signAuthEntry as SignAuthEntry,
    signTransaction: signTransaction as SignTransaction,
  };
}

/** What to tell the visitor, whether or not the failure was expected. */
export function describe(thrown: unknown): string {
  const error = explain(thrown);
  if ([UserError, WalletProblem, TableError].some((kind) => error instanceof kind))
    return (error as Error).message;
  console.error(error);
  report(error);
  return "Something failed that we did not expect. The details are in the browser console.";
}

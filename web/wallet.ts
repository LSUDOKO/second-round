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
import { fromKit, type KitWallet, type Wallet } from "./wallets";

/** Something about the wallet that the visitor can put right. */
export class WalletProblem extends Error {}

/** Checks everything that could stop the wallet from signing, before the run starts. */
export const open = (wallet: Wallet | KitWallet): Promise<Person> =>
  fromKit(wallet)
    ? import("./kit").then((kit) => kit.openKit(wallet))
    : wallet === "Hana"
      ? hana()
      : varial();

async function varial(): Promise<Person> {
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

/** What Hana puts in the page. It has no way to ask which network it is on. */
type Hana = {
  getPublicKey(): Promise<string>;
  signAuthEntry(request: { xdr: string; accountToSign?: string }): Promise<string>;
  signTransaction(request: {
    xdr: string;
    accountToSign?: string;
    networkPassphrase: string;
  }): Promise<string>;
};

async function hana(): Promise<Person> {
  const { stellar } = (window as { hanaWallet?: { stellar?: Hana } }).hanaWallet ?? {};
  if (!stellar) {
    throw new WalletProblem(
      "Hana is not available in this browser. Install the extension first (hanawallet.io), or use a throwaway key.",
    );
  }
  // It throws when the person says no, and does not say so in a way that a program can read.
  const asked = <T>(answer: Promise<T>) =>
    answer.catch((cause) => {
      throw new UserError("WalletDeclined", { cause });
    });
  const address = await asked(stellar.getPublicKey());
  return {
    address,
    signAuthEntry: async (xdr) => ({
      signedAuthEntry: await asked(stellar.signAuthEntry({ xdr, accountToSign: address })),
      signerAddress: address,
    }),
    signTransaction: async (xdr) => ({
      signedTxXdr: await asked(
        stellar.signTransaction({
          xdr,
          accountToSign: address,
          networkPassphrase: Networks.TESTNET,
        }),
      ),
      signerAddress: address,
    }),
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

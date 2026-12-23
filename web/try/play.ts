import { Keypair, Networks } from "@stellar/stellar-sdk";
import type { SignAuthEntry } from "@stellar/stellar-sdk/contract";
import { getNetworkDetails, isConnected, requestAccess, signAuthEntry } from "@stellar/varial-sdk";
import wasmUrl from "../../deployments/second_round.wasm?url";
import { explain, UserError } from "../../src/lib/errors";
import { type Person, personWith, runStory, type Say } from "../../src/lib/story";
import { report } from "../report";

/** Something about the wallet that the visitor can put right. */
class WalletProblem extends Error {}

export const throwaway = (): Person => personWith(Keypair.random());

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
  return { address, signAuthEntry: signAuthEntry as SignAuthEntry };
}

export async function play(visitor: Person, say: Say) {
  const wasm = await (await fetch(wasmUrl)).arrayBuffer();
  return runStory(new Uint8Array(wasm), say, visitor);
}

/** What to tell the visitor, whether or not the failure was expected. */
export function describe(thrown: unknown): string {
  const error = explain(thrown);
  if (error instanceof UserError || error instanceof WalletProblem) return error.message;
  console.error(error);
  report(error);
  return "Something failed that we did not expect. The details are in the browser console.";
}

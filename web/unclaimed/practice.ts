import { Keypair } from "@stellar/stellar-sdk";
import { type Person, personWith } from "../../src/lib/story";

export { practise } from "../../src/lib/balances";
export { describe, open as wallet } from "../wallet";

export const throwaway = (): Person => personWith(Keypair.random());

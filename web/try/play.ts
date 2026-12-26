import { Keypair } from "@stellar/stellar-sdk";
import wasmUrl from "../../deployments/second_round.wasm?url";
import { type Person, personWith, runStory, type Say } from "../../src/lib/story";

export { describe, open as wallet } from "../wallet";

export const throwaway = (): Person => personWith(Keypair.random());

export async function play(visitor: Person, say: Say) {
  const wasm = await (await fetch(wasmUrl)).arrayBuffer();
  return runStory(new Uint8Array(wasm), say, visitor);
}

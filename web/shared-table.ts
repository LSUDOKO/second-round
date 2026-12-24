import wasmUrl from "../deployments/second_round.wasm?url";
import { checkCode, connect, read } from "../src/lib/repayment";
import { findTable } from "../src/lib/shared";

/** The code that a repayment must run. */
export const wasm = async () => new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer());

/** The table that a contract names, if someone shared it. The caller must check what comes back. */
export async function sharedTable(contract: string): Promise<string> {
  await checkCode(contract, await wasm());
  return findTable(read(await connect(contract).config()).file_hash);
}

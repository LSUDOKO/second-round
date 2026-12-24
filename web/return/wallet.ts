import { custom, type EIP1193Provider } from "viem";
import { toUnits } from "../../src/lib/amount";
import { checkTarget } from "../../src/lib/bridge";
import type { Chain } from "../../src/lib/chains";
import { burn } from "../../src/lib/evm";
import { TableError } from "../../src/lib/file";
import { wasm } from "../shared-table";

/** Asks the visitor's browser wallet to burn test USDC for a repayment on Stellar. */
export async function burnWithWallet(chain: Chain, contract: string, amount: string) {
  const { ethereum } = window as { ethereum?: EIP1193Provider };
  if (!ethereum) throw new TableError("This browser has no wallet for that chain.");
  const units = toUnits(amount);
  if (units <= 0n || units % 10n) {
    throw new TableError("Write an amount above 0, with at most six decimals.");
  }
  await checkTarget(contract, units, await wasm());
  try {
    const [account] = await ethereum.request({ method: "eth_requestAccounts" });
    if (!account) throw new TableError("The wallet did not share an address.");
    return await burn(chain, custom(ethereum), account, contract, units / 10n);
  } catch (error) {
    // viem writes one clear sentence for people and many lines for developers.
    const { shortMessage } = error as { shortMessage?: string };
    throw shortMessage ? new TableError(shortMessage, { cause: error }) : error;
  }
}

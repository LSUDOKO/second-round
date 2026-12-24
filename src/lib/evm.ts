import {
  type Address,
  createPublicClient,
  createWalletClient,
  type Hash,
  parseAbi,
  type Transport,
} from "viem";
import type { LocalAccount } from "viem/accounts";
import { arbitrumSepolia, arcTestnet, avalancheFuji, baseSepolia, sepolia } from "viem/chains";
import { burnTerms, MESSENGER } from "./bridge";
import type { Chain } from "./chains";

/** Where USDC is on each chain. https://developers.circle.com/stablecoins/usdc-contract-addresses */
const NETWORKS = {
  0: { chain: sepolia, usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" },
  1: { chain: avalancheFuji, usdc: "0x5425890298aed601595a70AB815c96711a31Bc65" },
  3: { chain: arbitrumSepolia, usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d" },
  6: { chain: baseSepolia, usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
  26: { chain: arcTestnet, usdc: "0x3600000000000000000000000000000000000000" },
} as const;

const ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
]);
/** Wait until the other chain cannot undo the burn. This has no fee, so all of it arrives. */
const FINAL = 2000;

/** Burns USDC on another chain, so that Circle lets the same amount be minted for a repayment. */
export async function burn(
  from: Chain,
  transport: Transport,
  account: LocalAccount | Address,
  contract: string,
  millionths: bigint,
): Promise<Hash> {
  const { chain, usdc } = NETWORKS[from];
  const wallet = createWalletClient({ chain, transport, account });
  const reader = createPublicClient({ chain, transport });
  const final = async (hash: Hash) => {
    const { status } = await reader.waitForTransactionReceipt({ hash });
    if (status !== "success") throw new Error(`Transaction ${hash} failed`);
    return hash;
  };
  // A browser wallet may be on another chain, or not know this one. A plain key has no such thing.
  if (typeof account === "string") {
    await wallet.switchChain({ id: chain.id }).catch(() => wallet.addChain({ chain }));
  }
  await final(
    await wallet.writeContract({
      address: usdc,
      abi: ABI,
      functionName: "approve",
      args: [MESSENGER, millionths],
    }),
  );
  const { destinationDomain, mintRecipient, destinationCaller, hookData } = burnTerms(contract);
  return final(
    await wallet.writeContract({
      address: MESSENGER,
      abi: ABI,
      functionName: "depositForBurnWithHook",
      args: [
        millionths,
        destinationDomain,
        mintRecipient,
        usdc,
        destinationCaller,
        0n,
        FINAL,
        hookData,
      ],
    }),
  );
}

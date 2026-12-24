/** Circle's numbers for the test networks that USDC can come from. The burn contract is the same. */
export const CHAINS = {
  0: { name: "Ethereum Sepolia", tx: "https://sepolia.etherscan.io/tx/" },
  1: { name: "Avalanche Fuji", tx: "https://testnet.snowtrace.io/tx/" },
  3: { name: "Arbitrum Sepolia", tx: "https://sepolia.arbiscan.io/tx/" },
  6: { name: "Base Sepolia", tx: "https://sepolia.basescan.org/tx/" },
  26: { name: "Arc Testnet", tx: "https://explorer.testnet.arc.io/tx/" },
} as const;
export type Chain = keyof typeof CHAINS;

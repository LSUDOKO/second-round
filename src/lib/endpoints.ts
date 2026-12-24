// The site's first page uses this file, so it must not import the Stellar SDK.

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
/** The main network. It is only ever read. */
export const PUBLIC_HORIZON_URL = "https://horizon.stellar.org";
export const PUBLIC_RPC_URL = "https://mainnet.sorobanrpc.com";

/** Circle, which signs that USDC was burned on another chain. */
export const CIRCLE_URL = "https://iris-api-sandbox.circle.com";

/** Our own site, which also keeps published tables. */
export const SITE_URL = "https://second-round.adoranto737.workers.dev";

export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractLink = (id: string) =>
  `https://stellar.expert/explorer/testnet/contract/${id}`;

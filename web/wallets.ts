/** Wallets we reach through Stellar Wallets Kit. Its code is loaded only when one is chosen. */
export const KIT_WALLETS = ["Klever", "OneKey", "xBull", "LOBSTR", "Rabet"] as const;
export type KitWallet = (typeof KIT_WALLETS)[number];
export const fromKit = (name: string): name is KitWallet =>
  (KIT_WALLETS as readonly string[]).includes(name);

/** Wallets that can sign one call and let someone else send it, so the person needs no XLM. */
export const WALLETS = ["Varial", "Hana", "Klever", "OneKey"] as const;
export type Wallet = (typeof WALLETS)[number];

/**
 * A lead sends their own transactions, and any wallet can sign those. Albedo and xBull are
 * websites. xBull, LOBSTR and Rabet cannot sign a single call, so they are for leads only.
 */
export const LEAD_WALLETS = [...WALLETS, "Albedo", "xBull", "LOBSTR", "Rabet"] as const;
export type LeadWallet = (typeof LEAD_WALLETS)[number];

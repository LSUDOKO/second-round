/** Wallets that can sign one call and let someone else send it, so the person needs no XLM. */
export const WALLETS = ["Varial", "Hana"] as const;
export type Wallet = (typeof WALLETS)[number];

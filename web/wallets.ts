/** Wallets that can sign one call and let someone else send it, so the person needs no XLM. */
export const WALLETS = ["Varial", "Hana"] as const;
export type Wallet = (typeof WALLETS)[number];

/** A lead sends their own transactions, and any wallet can sign those. Albedo is a website. */
export const LEAD_WALLETS = [...WALLETS, "Albedo"] as const;
export type LeadWallet = (typeof LEAD_WALLETS)[number];

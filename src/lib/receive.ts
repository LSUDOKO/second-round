// The look-up page uses this file, so it must not import the Stellar SDK.
import { toUnits } from "./amount";

/** The part of a Horizon account that decides whether it can receive a payment. */
export type Account = {
  balances: {
    asset_code?: string;
    asset_issuer?: string;
    balance: string;
    limit?: string;
    is_authorized?: boolean;
  }[];
};

/** The least XLM that opens an account, in its smallest unit. */
const NEW_ACCOUNT = 10_000_000n;

export type Block = "no account" | "no trustline" | "frozen" | "full";

/** Why the token would refuse this payment, or undefined if nothing stops it. */
export function blockedBy(
  payTo: string,
  asset: string,
  amount: bigint,
  account: Account | undefined,
): Block | undefined {
  if (payTo.startsWith("C")) return undefined; // A contract needs no account or trustline.
  // Enough XLM opens the account by itself.
  if (asset === "native") return account || amount >= NEW_ACCOUNT ? undefined : "no account";
  if (!account) return "no account";
  const [code, issuer] = asset.split(":");
  const line = account.balances.find((b) => b.asset_code === code && b.asset_issuer === issuer);
  if (!line) return "no trustline";
  if (line.is_authorized === false) return "frozen";
  if (line.limit && toUnits(line.limit) - toUnits(line.balance) < amount) return "full";
}

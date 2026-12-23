import { toUnits } from "../src/lib/amount";
import { due } from "../src/lib/rule";
import type { Row } from "../src/lib/table";
import type { Account } from "./chain";
import { type Debts, money } from "./tables";

/** Where one debt stands, and what the person can do about it. */
export type Standing = {
  /** They can be paid this now, or could be once the block is gone. */
  due: bigint;
  /** Still owed, but the money has not come back. */
  missing: bigint;
  state: "ready" | "blocked" | "waiting" | "finished";
  reason: string;
  next: string;
};

type Facts = {
  debts: Debts;
  row: Row;
  /** Every deposit the contract has counted for this asset. */
  counted: bigint;
  /** What the contract has paid on this row. */
  paid: bigint;
  /** The account at `payTo`, or undefined if nobody has opened it. Contracts have none. */
  account: Account | undefined;
};

const CLAIM =
  "The owner signs once. That opens it and collects the money. The repayment has XLM to help with the cost while its budget lasts.";

export function standing({ debts, row, counted, paid, account }: Facts): Standing {
  const dueNow = due(debts, row, counted) - paid;
  const missing = row.owed - row.prior - paid - dueNow;
  const answer = (state: Standing["state"], reason: string, next: string): Standing => ({
    due: dueNow,
    missing,
    state,
    reason,
    next,
  });

  if (dueNow === 0n) {
    return missing === 0n
      ? answer("finished", "This debt is repaid in full.", "There is nothing left to do.")
      : answer(
          "waiting",
          `Nothing is due right now. The other ${money(missing)} ${debts.code} has not come back yet.`,
          "There is nothing to do. When more money is deposited, anyone can send this address its part.",
        );
  }
  const block = cannotReceive(debts, row, account, dueNow);
  if (block) return answer("blocked", ...block);
  return answer(
    "ready",
    "Nothing stops this payment.",
    "Anyone can send it now, with no signature from this address. The owner can also claim it.",
  );
}

/** Why the token would refuse the payment, and the way out. */
function cannotReceive(
  { asset, code }: Debts,
  { payTo }: Row,
  account: Account | undefined,
  amount: bigint,
): [reason: string, next: string] | undefined {
  if (payTo.startsWith("C")) return undefined; // A contract needs no account or trustline.
  if (!account) return ["This address has no account on Stellar yet.", CLAIM];
  if (asset === "native") return undefined;

  const issuer = asset.split(":")[1];
  const line = account.balances.find((b) => b.asset_code === code && b.asset_issuer === issuer);
  if (!line) {
    return [`This account has no trustline for ${code}, so it cannot hold it yet.`, CLAIM];
  }
  if (line.is_authorized === false) {
    return [
      `The issuer of ${code} has frozen this account's trustline.`,
      "Only the issuer can lift that. The money stays reserved for this address until then.",
    ];
  }
  if (line.limit && toUnits(line.limit) - toUnits(line.balance) < amount) {
    return [
      `This account's limit for ${code} is too low for the payment.`,
      `Raise the trustline limit for ${code} in your wallet. The money stays reserved until then.`,
    ];
  }
  return undefined;
}

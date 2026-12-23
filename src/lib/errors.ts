import { RepayError } from "../generated/types";

/** What each failure means to the person who caused it or can fix it. */
const TEXT = {
  BadConfig: "The setup is empty, repeated or out of range.",
  NotStellarAsset: "Only Stellar assets can be repaid.",
  NoTable: "This asset is not repaid here.",
  BadProof: "This row is not in the published table.",
  BadRow: "This row belongs to someone else, or its amounts are not valid.",
  NotLocked: "The notice period has not ended, so no money can move yet.",
  Locked: "The table is locked and can no longer change.",
  Cancelled: "This repayment was cancelled.",
  NothingToTake: "The debt is already covered, or there is no new money.",
  NothingDue: "Nothing is due right now.",
  OverCap: "This needs more XLM from the budget than you allowed.",
  NeedsXlm: "The XLM budget cannot help here. Send a little XLM to the address, then claim again.",
  TokenRefused: "The token refused the payment. The account may be frozen or full.",
  BudgetClosed: "The XLM budget has ended.",
  BudgetOpen: "The XLM budget has not ended yet.",
  NetworkBusy: "Testnet is busy. Try again in a minute.",
  NetworkDown: "Testnet cannot be reached.",
  NotFound: "Testnet has no record of this. It may have been reset.",
  WalletDeclined: "The wallet did not sign.",
} as const;

export type Code = keyof typeof TEXT;

/** A failure a person can understand and act on. Everything else is a bug. */
export class UserError extends Error {
  override name = "UserError";
  constructor(
    readonly code: Code,
    options?: ErrorOptions,
  ) {
    super(TEXT[code], options);
  }
}

/** Turns known contract, network and wallet failures into a UserError, and leaves bugs alone. */
export function explain(error: unknown): unknown {
  if (error instanceof UserError) return error;
  const text = error instanceof Error ? error.message : String(error);
  const cause = { cause: error };
  const number = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  const known = (RepayError as Record<string, { message: string }>)[number ?? ""];
  if (known && known.message in TEXT) return new UserError(known.message as Code, cause);
  if (text.includes("TRY_AGAIN_LATER")) return new UserError("NetworkBusy", cause);
  if (/unable to connect|fetch failed|failed to fetch|ENOTFOUND|\b50[234]\b/i.test(text)) {
    return new UserError("NetworkDown", cause);
  }
  if (error instanceof Error && error.name === "UserRejectedError") {
    return new UserError("WalletDeclined", cause);
  }
  return error;
}

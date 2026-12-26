import { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { ObjectionError } from "../generated/objections/types";
import { RepayError } from "../generated/types";

/** What each failure means to the person who caused it or can fix it. */
const TEXT = {
  BadConfig: "The setup is empty, repeated or out of range.",
  NotStellarAsset: "Only Stellar assets can be repaid.",
  NoTable: "This asset is not repaid here.",
  BadProof: "This row is not in the published table.",
  BadRow: "This row belongs to someone else, or its amounts are not valid.",
  NotLocked: "The notice period has not ended, so deposits and payments are closed.",
  Locked: "The table is locked and can no longer change.",
  Cancelled: "This repayment was cancelled.",
  NothingToTake: "The debt is already covered, or there is no new money.",
  NothingDue: "Nothing is due right now.",
  OverCap: "This needs more XLM from the budget than you allowed.",
  NeedsXlm: "The XLM budget cannot help here. Send a little XLM to the address, then claim again.",
  TokenRefused: "The token refused the payment. The account may be frozen or full.",
  BudgetClosed: "The XLM budget has ended.",
  BudgetOpen: "The XLM budget has not ended yet.",
  BadText: "Write something, in at most 500 bytes.",
  TooLate: "The table is locked or cancelled, so it is too late to object here.",
  NoAccount: "This address has no account on Stellar, so the network cannot check its signature.",
  NoObjection: "There is no such objection.",
  NetworkBusy: "The network is busy. Try again in a minute.",
  NetworkDown: "The network cannot be reached.",
  Unconfirmed:
    "This was sent, but the network did not say how it ended. It may have worked, so look before you try again.",
  NotFound: "Testnet has no record of this. It may have been reset.",
  CostsTooMuch: "The service does not pay this much for one call. Send it yourself.",
  Archived:
    "The network has archived some payment records. Restore them first. The runbook says how.",
  AlreadyHere: "This money was already brought to Stellar.",
  WalletDeclined: "The wallet did not sign.",
} as const;

export type Code = keyof typeof TEXT;

/** A failure a person can understand and act on. Everything else is a bug. */
export class UserError extends Error {
  override name = "UserError";
  constructor(
    readonly code: Code,
    options?: ErrorOptions,
    /** Where to look, for example. It is shown after the sentence. */
    more = "",
  ) {
    super(`${TEXT[code]} ${more}`.trim(), options);
  }
}

/** Each contract uses different numbers. The last one is Circle's, for a message used before. */
const ERRORS: Record<string, { message: string }> = {
  ...RepayError,
  ...ObjectionError,
  6908: { message: "AlreadyHere" },
};

/** Bun, Chrome, Firefox and Safari each say it their own way. */
const OFFLINE =
  /unable to connect|fetch failed|failed to fetch|network ?error|load failed|ENOTFOUND|ECONNRESET|socket hang up|connection was closed|timed? ?out|\b50[234]\b/i;

/** Turns known contract, network and wallet failures into a UserError, and leaves bugs alone. */
export function explain(error: unknown): unknown {
  if (error instanceof UserError) return error;
  const text = error instanceof Error ? error.message : String(error);
  const cause = { cause: error };
  const number = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  const known = ERRORS[number ?? ""];
  if (known && known.message in TEXT) return new UserError(known.message as Code, cause);
  if (/TRY_AGAIN_LATER|status(?: code)? 429|too many requests/i.test(text))
    return new UserError("NetworkBusy", cause);
  if (OFFLINE.test(text)) {
    return new UserError("NetworkDown", cause);
  }
  if (error instanceof AssembledTransaction.Errors.UserRejected) {
    return new UserError("WalletDeclined", cause);
  }
  return error;
}

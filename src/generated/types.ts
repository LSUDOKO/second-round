import {Address} from '@stellar/stellar-sdk';

    /**
 * The parts of a repayment that never change.
 */
export interface Setup {
  budget_period: bigint;
  lead: string;
  notice: bigint;
  return_to: string;
  xlm: string;
}

/**
 * One asset's table, with any one of its rows to show that the numbers belong together.
 */
export interface Import {
  asset: string;
  proof: Uint8Array;
  sample: Row;
  table: Table;
}

/**
 * What one `deliver` call did.
 */
export interface Delivery {
  paid: bigint;
  /**
   * (row, token error code) for each row the token refused.
   */
  skipped: Array<[number, number]>;
}

/**
 * Struct: Claim
 */
export interface Claim {
  asset: string;
  proof: Uint8Array;
  row: Row;
}

/**
 * Codes start at 101. A token's own codes are below 100 and reach the caller in the same form.
 */
export const RepayError = {
  /**
   * The setup is empty, repeated or out of range.
   */
  101 : { message: "BadConfig" },
  /**
   * Only Stellar Asset Contracts are accepted.
   */
  102 : { message: "NotStellarAsset" },
  /**
   * This asset is not repaid here.
   */
  103 : { message: "NoTable" },
  /**
   * The row is not in the published table.
   */
  104 : { message: "BadProof" },
  /**
   * The row's amounts or position are not valid, or it pays someone else.
   */
  105 : { message: "BadRow" },
  /**
   * The notice period has not ended.
   */
  106 : { message: "NotLocked" },
  /**
   * The table is locked and can no longer change.
   */
  107 : { message: "Locked" },
  /**
   * This repayment was cancelled.
   */
  108 : { message: "Cancelled" },
  /**
   * There is no new money to take, or the debt is already covered.
   */
  109 : { message: "NothingToTake" },
  /**
   * Nothing is due to this person now.
   */
  110 : { message: "NothingDue" },
  /**
   * The claim needs more XLM than the signer allowed.
   */
  111 : { message: "OverCap" },
  /**
   * The payee needs XLM of their own first.
   */
  112 : { message: "NeedsXlm" },
  /**
   * The token refused the transfer.
   */
  113 : { message: "TokenRefused" },
  /**
   * The XLM budget has ended.
   */
  114 : { message: "BudgetClosed" },
  /**
   * The XLM budget has not ended yet.
   */
  115 : { message: "BudgetOpen" }
}

/**
 * A payee collected what they were due. `xlm` is what the budget gave them.
 */
export interface ClaimedEvent {
  name: "Claimed";
  data: {
    pay_to: string;
    xlm?: bigint;
  };
}

/**
 * New money was added to a pool. `returned` is what was above the debt.
 */
export interface CountedEvent {
  name: "Counted";
  data: {
    asset: string;
    amount?: bigint;
    returned?: bigint;
  };
}

/**
 * Event: Cancelled
 */
export interface CancelledEvent {
  name: "Cancelled";
  data: {

  };
}

/**
 * One batch of payments. `skipped` lists (row, token error code).
 * There is one event per batch because the network limits event size, and each payment
 * already has the token's own transfer event.
 */
export interface DeliveredEvent {
  name: "Delivered";
  data: {
    asset: string;
    paid?: bigint;
    skipped?: Array<[number, number]>;
  };
}

/**
 * A table was published. It locks at `locks_at` unless it changes again.
 */
export interface PublishedEvent {
  name: "Published";
  data: {
    file_hash?: Uint8Array;
    locks_at?: bigint;
  };
}

/**
 * Money for one asset that has arrived since the lock.
 */
export interface Pool {
  counted: bigint;
  delivered: bigint;
}

/**
 * Struct: Config
 */
export interface Config {
  /**
   * The repaid assets, in the order given at creation.
   */
  assets: Array<string>;
  /**
   * Seconds after the lock during which the XLM budget helps payees.
   */
  budget_period: bigint;
  cancelled: boolean;
  /**
   * SHA-256 of the published table file.
   */
  file_hash: Uint8Array;
  lead: string;
  locks_at: bigint;
  /**
   * Seconds between publishing a table and its lock.
   */
  notice: bigint;
  /**
   * Receives unused budget, money above the debt, and money sent to a cancelled contract.
   */
  return_to: string;
  xlm: string;
}

/**
 * One debt. `pay_to` receives the money; `claimant` records who it is for.
 */
export interface Row {
  /**
   * What this row needs to reach the share round one gave to others. Paid first.
   */
  catch_up: bigint;
  claimant: string;
  index: number;
  owed: bigint;
  pay_to: string;
  /**
   * Already paid before this contract existed.
   */
  prior: bigint;
}

/**
 * The commitment to one asset's table. Amounts are in the token's smallest unit.
 */
export interface Table {
  /**
   * Sum of `catch_up` over all rows.
   */
  catch_up: bigint;
  depth: number;
  /**
   * Sum of `owed - prior` over all rows.
   */
  owed: bigint;
  root: Uint8Array;
}
    export type ContractEvent = ClaimedEvent | CountedEvent | CancelledEvent | DeliveredEvent | PublishedEvent;
    
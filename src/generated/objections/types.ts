import {Address} from '@stellar/stellar-sdk';

    /**
 * Event: Answered
 */
export interface AnsweredEvent {
  name: "Answered";
  data: {
    repayment: string;
    who: string;
    number?: number;
  };
}

/**
 * Event: Objected
 */
export interface ObjectedEvent {
  name: "Objected";
  data: {
    repayment: string;
    who: string;
    number?: number;
  };
}

/**
 * Struct: Objection
 */
export interface Objection {
  /**
   * What the lead said, or empty.
   */
  answer: string;
  /**
   * The table it is about. The lead can publish a new one, which has another hash.
   */
  file_hash: Uint8Array;
  made_at: bigint;
  text: string;
  who: string;
  withdrawn: boolean;
}

/**
 * Event: Withdrawn
 */
export interface WithdrawnEvent {
  name: "Withdrawn";
  data: {
    repayment: string;
    who: string;
    number?: number;
  };
}

/**
 * The repayment uses 101 and up, and a caller must be able to tell the two apart.
 */
export const ObjectionError = {
  /**
   * The text is empty or too long.
   */
  201 : { message: "BadText" },
  /**
   * The table is locked, or the repayment was cancelled.
   */
  202 : { message: "TooLate" },
  /**
   * Nobody made this objection.
   */
  203 : { message: "NoObjection" }
}
    export type ContractEvent = AnsweredEvent | ObjectedEvent | WithdrawnEvent;
    
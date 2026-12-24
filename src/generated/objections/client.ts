import {Objection, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Up to 50 objections, oldest first, beginning with number `start`.
   */
  list(args: { repayment: string | Address; start: number }, options?: MethodOptions): Promise<AssembledTransaction<Array<Objection>>>;
  count(args: { repayment: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Replies to an objection, also after the lock. Only the repayment's lead can do this.
   */
  answer(args: { repayment: string | Address; number: number; text: string }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Objects to the table as it is now, and returns the objection's number. Each address has one
   * objection for each repayment, so a second one replaces the first and its answer.
   */
  object(args: { repayment: string | Address; who: string | Address; text: string }, options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Says that the objection is settled. The text stays, because others may have read it.
   */
  withdraw(args: { repayment: string | Address; who: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAEFVcCB0byA1MCBvYmplY3Rpb25zLCBvbGRlc3QgZmlyc3QsIGJlZ2lubmluZyB3aXRoIG51bWJlciBgc3RhcnRgLgAAAAAAAARsaXN0AAAAAgAAAAAAAAAJcmVwYXltZW50AAAAAAAAEwAAAAAAAAAFc3RhcnQAAAAAAAAEAAAAAQAAA+oAAAfQAAAACU9iamVjdGlvbgAAAA==", "AAAAAAAAAAAAAAAFY291bnQAAAAAAAABAAAAAAAAAAlyZXBheW1lbnQAAAAAAAATAAAAAQAAAAQ=", "AAAABQAAAAAAAAAAAAAACEFuc3dlcmVkAAAAAQAAAAhhbnN3ZXJlZAAAAAMAAAAAAAAACXJlcGF5bWVudAAAAAAAABMAAAABAAAAAAAAAAN3aG8AAAAAEwAAAAEAAAAAAAAABm51bWJlcgAAAAAABAAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACE9iamVjdGVkAAAAAQAAAAhvYmplY3RlZAAAAAMAAAAAAAAACXJlcGF5bWVudAAAAAAAABMAAAABAAAAAAAAAAN3aG8AAAAAEwAAAAEAAAAAAAAABm51bWJlcgAAAAAABAAAAAAAAAAC", "AAAAAQAAAAAAAAAAAAAACU9iamVjdGlvbgAAAAAAAAYAAAAdV2hhdCB0aGUgbGVhZCBzYWlkLCBvciBlbXB0eS4AAAAAAAAGYW5zd2VyAAAAAAAQAAAATlRoZSB0YWJsZSBpdCBpcyBhYm91dC4gVGhlIGxlYWQgY2FuIHB1Ymxpc2ggYSBuZXcgb25lLCB3aGljaCBoYXMgYW5vdGhlciBoYXNoLgAAAAAACWZpbGVfaGFzaAAAAAAAA+4AAAAgAAAAAAAAAAdtYWRlX2F0AAAAAAYAAAAAAAAABHRleHQAAAAQAAAAAAAAAAN3aG8AAAAAEwAAAAAAAAAJd2l0aGRyYXduAAAAAAAAAQ==", "AAAAAAAAAFRSZXBsaWVzIHRvIGFuIG9iamVjdGlvbiwgYWxzbyBhZnRlciB0aGUgbG9jay4gT25seSB0aGUgcmVwYXltZW50J3MgbGVhZCBjYW4gZG8gdGhpcy4AAAAGYW5zd2VyAAAAAAADAAAAAAAAAAlyZXBheW1lbnQAAAAAAAATAAAAAAAAAAZudW1iZXIAAAAAAAQAAAAAAAAABHRleHQAAAAQAAAAAA==", "AAAAAAAAAKxPYmplY3RzIHRvIHRoZSB0YWJsZSBhcyBpdCBpcyBub3csIGFuZCByZXR1cm5zIHRoZSBvYmplY3Rpb24ncyBudW1iZXIuIEVhY2ggYWRkcmVzcyBoYXMgb25lCm9iamVjdGlvbiBmb3IgZWFjaCByZXBheW1lbnQsIHNvIGEgc2Vjb25kIG9uZSByZXBsYWNlcyB0aGUgZmlyc3QgYW5kIGl0cyBhbnN3ZXIuAAAABm9iamVjdAAAAAAAAwAAAAAAAAAJcmVwYXltZW50AAAAAAAAEwAAAAAAAAADd2hvAAAAABMAAAAAAAAABHRleHQAAAAQAAAAAQAAAAQ=", "AAAABQAAAAAAAAAAAAAACVdpdGhkcmF3bgAAAAAAAAEAAAAJd2l0aGRyYXduAAAAAAAAAwAAAAAAAAAJcmVwYXltZW50AAAAAAAAEwAAAAEAAAAAAAAAA3dobwAAAAATAAAAAQAAAAAAAAAGbnVtYmVyAAAAAAAEAAAAAAAAAAI=", "AAAAAAAAAFRTYXlzIHRoYXQgdGhlIG9iamVjdGlvbiBpcyBzZXR0bGVkLiBUaGUgdGV4dCBzdGF5cywgYmVjYXVzZSBvdGhlcnMgbWF5IGhhdmUgcmVhZCBpdC4AAAAId2l0aGRyYXcAAAACAAAAAAAAAAlyZXBheW1lbnQAAAAAAAATAAAAAAAAAAN3aG8AAAAAEwAAAAA=", "AAAABAAAAE9UaGUgcmVwYXltZW50IHVzZXMgMTAxIGFuZCB1cCwgYW5kIGEgY2FsbGVyIG11c3QgYmUgYWJsZSB0byB0ZWxsIHRoZSB0d28gYXBhcnQuAAAAAAAAAAAOT2JqZWN0aW9uRXJyb3IAAAAAAAMAAAAeVGhlIHRleHQgaXMgZW1wdHkgb3IgdG9vIGxvbmcuAAAAAAAHQmFkVGV4dAAAAADJAAAANFRoZSB0YWJsZSBpcyBsb2NrZWQsIG9yIHRoZSByZXBheW1lbnQgd2FzIGNhbmNlbGxlZC4AAAAHVG9vTGF0ZQAAAADKAAAAG05vYm9keSBtYWRlIHRoaXMgb2JqZWN0aW9uLgAAAAALTm9PYmplY3Rpb24AAAAAyw=="]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    list : this.txFromJson<Array<Objection>>,  count : this.txFromJson<number>,  answer : this.txFromJson<void>,  object : this.txFromJson<number>,  withdraw : this.txFromJson<void>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Answered" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  answeredEventFilter(topicValues?: { repayment?: string | Address; who?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Answered", topicValues);
  }
  /**
   * Build a topics filter row for the "Objected" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  objectedEventFilter(topicValues?: { repayment?: string | Address; who?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Objected", topicValues);
  }
  /**
   * Build a topics filter row for the "Withdrawn" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawnEventFilter(topicValues?: { repayment?: string | Address; who?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Withdrawn", topicValues);
  }
}
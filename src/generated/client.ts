import {Table, Pool, Claim, Config, Row, Delivery, Setup, Import, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * What this contract has sent to a row so far.
   */
  paid(args: { asset: string | Address; row: number }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  asset(args: { asset: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<[Table, Pool]>>;
  /**
   * Pays every listed row to `pay_to`, opening the account and trustlines it needs.
   * `pay_to` signs and anyone can send it. All or nothing, except that rows with nothing due
   * are passed over. `max_xlm` limits the budget used, and the result is what was used.
   */
  claim(args: { pay_to: string | Address; claims: Array<Claim>; max_xlm: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Recognises tokens that were sent straight to this address, and returns how many joined
   * the pool or the XLM budget. Money nobody is owed goes to the return address.
   */
  count(args: { asset: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * XLM left for account and trustline reserves.
   */
  budget(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Ends the repayment for good during the notice period. Lead only.
   */
  cancel(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<Config>>;
  /**
   * Adds XLM that opens accounts and trustlines for payees.
   */
  top_up(args: { from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Sends each row what it is due. Anyone can call this. A bad proof stops the batch.
   * A refused transfer skips that row, which stays payable.
   */
  deliver(args: { asset: string | Address; rows: Array<Row>; proofs: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Delivery>>;
  /**
   * Adds money. Takes at most what is still owed, and returns what it took.
   */
  deposit(args: { from: string | Address; asset: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Sends unused budget to the return address once its period is over. Anyone can call it.
   */
  end_budget(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Replaces every table during the notice period, and restarts the clock. Lead only.
   * The assets and their order stay the same.
   */
  replace_table(args: { file_hash: Uint8Array; imports: Array<Import> }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAACtUaGUgcGFydHMgb2YgYSByZXBheW1lbnQgdGhhdCBuZXZlciBjaGFuZ2UuAAAAAAAAAAAFU2V0dXAAAAAAAAAFAAAAAAAAAA1idWRnZXRfcGVyaW9kAAAAAAAABgAAAAAAAAAEbGVhZAAAABMAAAAAAAAABm5vdGljZQAAAAAABgAAAAAAAAAJcmV0dXJuX3RvAAAAAAAAEwAAAAAAAAADeGxtAAAAABM=", "AAAAAQAAAFVPbmUgYXNzZXQncyB0YWJsZSwgd2l0aCBhbnkgb25lIG9mIGl0cyByb3dzIHRvIHNob3cgdGhhdCB0aGUgbnVtYmVycyBiZWxvbmcgdG9nZXRoZXIuAAAAAAAAAAAAAAZJbXBvcnQAAAAAAAQAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAAAAAAFcHJvb2YAAAAAAAAOAAAAAAAAAAZzYW1wbGUAAAAAB9AAAAADUm93AAAAAAAAAAAFdGFibGUAAAAAAAfQAAAABVRhYmxlAAAA", "AAAAAQAAABxXaGF0IG9uZSBgZGVsaXZlcmAgY2FsbCBkaWQuAAAAAAAAAAhEZWxpdmVyeQAAAAIAAAAAAAAABHBhaWQAAAAHAAAANyhyb3csIHRva2VuIGVycm9yIGNvZGUpIGZvciBlYWNoIHJvdyB0aGUgdG9rZW4gcmVmdXNlZC4AAAAAB3NraXBwZWQAAAAD6gAAA+0AAAACAAAABAAAAAQ=", "AAAAAAAAACxXaGF0IHRoaXMgY29udHJhY3QgaGFzIHNlbnQgdG8gYSByb3cgc28gZmFyLgAAAARwYWlkAAAAAgAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAANyb3cAAAAABAAAAAEAAAAH", "AAAAAAAAAAAAAAAFYXNzZXQAAAAAAAABAAAAAAAAAAVhc3NldAAAAAAAABMAAAABAAAD7QAAAAIAAAfQAAAABVRhYmxlAAAAAAAH0AAAAARQb29s", "AAAAAAAAAPxQYXlzIGV2ZXJ5IGxpc3RlZCByb3cgdG8gYHBheV90b2AsIG9wZW5pbmcgdGhlIGFjY291bnQgYW5kIHRydXN0bGluZXMgaXQgbmVlZHMuCmBwYXlfdG9gIHNpZ25zIGFuZCBhbnlvbmUgY2FuIHNlbmQgaXQuIEFsbCBvciBub3RoaW5nLCBleGNlcHQgdGhhdCByb3dzIHdpdGggbm90aGluZyBkdWUKYXJlIHBhc3NlZCBvdmVyLiBgbWF4X3hsbWAgbGltaXRzIHRoZSBidWRnZXQgdXNlZCwgYW5kIHRoZSByZXN1bHQgaXMgd2hhdCB3YXMgdXNlZC4AAAAFY2xhaW0AAAAAAAADAAAAAAAAAAZwYXlfdG8AAAAAABMAAAAAAAAABmNsYWltcwAAAAAD6gAAB9AAAAAFQ2xhaW0AAAAAAAAAAAAAB21heF94bG0AAAAABwAAAAEAAAAH", "AAAAAAAAAKNSZWNvZ25pc2VzIHRva2VucyB0aGF0IHdlcmUgc2VudCBzdHJhaWdodCB0byB0aGlzIGFkZHJlc3MsIGFuZCByZXR1cm5zIGhvdyBtYW55IGpvaW5lZAp0aGUgcG9vbCBvciB0aGUgWExNIGJ1ZGdldC4gTW9uZXkgbm9ib2R5IGlzIG93ZWQgZ29lcyB0byB0aGUgcmV0dXJuIGFkZHJlc3MuAAAAAAVjb3VudAAAAAAAAAEAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAEAAAAH", "AAAAAAAAACxYTE0gbGVmdCBmb3IgYWNjb3VudCBhbmQgdHJ1c3RsaW5lIHJlc2VydmVzLgAAAAZidWRnZXQAAAAAAAAAAAABAAAABw==", "AAAAAAAAAEBFbmRzIHRoZSByZXBheW1lbnQgZm9yIGdvb2QgZHVyaW5nIHRoZSBub3RpY2UgcGVyaW9kLiBMZWFkIG9ubHkuAAAABmNhbmNlbAAAAAAAAAAAAAA=", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAGQ29uZmlnAAA=", "AAAAAAAAADdBZGRzIFhMTSB0aGF0IG9wZW5zIGFjY291bnRzIGFuZCB0cnVzdGxpbmVzIGZvciBwYXllZXMuAAAAAAZ0b3BfdXAAAAAAAAIAAAAAAAAABGZyb20AAAATAAAAAAAAAAZhbW91bnQAAAAAAAcAAAAA", "AAAAAAAAAIlTZW5kcyBlYWNoIHJvdyB3aGF0IGl0IGlzIGR1ZS4gQW55b25lIGNhbiBjYWxsIHRoaXMuIEEgYmFkIHByb29mIHN0b3BzIHRoZSBiYXRjaC4KQSByZWZ1c2VkIHRyYW5zZmVyIHNraXBzIHRoYXQgcm93LCB3aGljaCBzdGF5cyBwYXlhYmxlLgAAAAAAAAdkZWxpdmVyAAAAAAMAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAAAAAAEcm93cwAAA+oAAAfQAAAAA1JvdwAAAAAAAAAABnByb29mcwAAAAAADgAAAAEAAAfQAAAACERlbGl2ZXJ5", "AAAAAAAAAEdBZGRzIG1vbmV5LiBUYWtlcyBhdCBtb3N0IHdoYXQgaXMgc3RpbGwgb3dlZCwgYW5kIHJldHVybnMgd2hhdCBpdCB0b29rLgAAAAAHZGVwb3NpdAAAAAADAAAAAAAAAARmcm9tAAAAEwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAcAAAABAAAABw==", "AAAAAAAAAFZTZW5kcyB1bnVzZWQgYnVkZ2V0IHRvIHRoZSByZXR1cm4gYWRkcmVzcyBvbmNlIGl0cyBwZXJpb2QgaXMgb3Zlci4gQW55b25lIGNhbiBjYWxsIGl0LgAAAAAACmVuZF9idWRnZXQAAAAAAAAAAAAA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABXNldHVwAAAAAAAH0AAAAAVTZXR1cAAAAAAAAAAAAAAJZmlsZV9oYXNoAAAAAAAD7gAAACAAAAAAAAAAB2ltcG9ydHMAAAAD6gAAB9AAAAAGSW1wb3J0AAAAAAAA", "AAAAAAAAAHtSZXBsYWNlcyBldmVyeSB0YWJsZSBkdXJpbmcgdGhlIG5vdGljZSBwZXJpb2QsIGFuZCByZXN0YXJ0cyB0aGUgY2xvY2suIExlYWQgb25seS4KVGhlIGFzc2V0cyBhbmQgdGhlaXIgb3JkZXIgc3RheSB0aGUgc2FtZS4AAAAADXJlcGxhY2VfdGFibGUAAAAAAAACAAAAAAAAAAlmaWxlX2hhc2gAAAAAAAPuAAAAIAAAAAAAAAAHaW1wb3J0cwAAAAPqAAAH0AAAAAZJbXBvcnQAAAAAAAA=", "AAAAAQAAAAAAAAAAAAAABUNsYWltAAAAAAAAAwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAAVwcm9vZgAAAAAAAA4AAAAAAAAAA3JvdwAAAAfQAAAAA1JvdwA=", "AAAABAAAAFxDb2RlcyBzdGFydCBhdCAxMDEuIEEgdG9rZW4ncyBvd24gY29kZXMgYXJlIGJlbG93IDEwMCBhbmQgcmVhY2ggdGhlIGNhbGxlciBpbiB0aGUgc2FtZSBmb3JtLgAAAAAAAAAKUmVwYXlFcnJvcgAAAAAADwAAAC1UaGUgc2V0dXAgaXMgZW1wdHksIHJlcGVhdGVkIG9yIG91dCBvZiByYW5nZS4AAAAAAAAJQmFkQ29uZmlnAAAAAAAAZQAAACpPbmx5IFN0ZWxsYXIgQXNzZXQgQ29udHJhY3RzIGFyZSBhY2NlcHRlZC4AAAAAAA9Ob3RTdGVsbGFyQXNzZXQAAAAAZgAAAB5UaGlzIGFzc2V0IGlzIG5vdCByZXBhaWQgaGVyZS4AAAAAAAdOb1RhYmxlAAAAAGcAAAAmVGhlIHJvdyBpcyBub3QgaW4gdGhlIHB1Ymxpc2hlZCB0YWJsZS4AAAAAAAhCYWRQcm9vZgAAAGgAAABFVGhlIHJvdydzIGFtb3VudHMgb3IgcG9zaXRpb24gYXJlIG5vdCB2YWxpZCwgb3IgaXQgcGF5cyBzb21lb25lIGVsc2UuAAAAAAAABkJhZFJvdwAAAAAAaQAAACBUaGUgbm90aWNlIHBlcmlvZCBoYXMgbm90IGVuZGVkLgAAAAlOb3RMb2NrZWQAAAAAAABqAAAALVRoZSB0YWJsZSBpcyBsb2NrZWQgYW5kIGNhbiBubyBsb25nZXIgY2hhbmdlLgAAAAAAAAZMb2NrZWQAAAAAAGsAAAAdVGhpcyByZXBheW1lbnQgd2FzIGNhbmNlbGxlZC4AAAAAAAAJQ2FuY2VsbGVkAAAAAAAAbAAAAD5UaGVyZSBpcyBubyBuZXcgbW9uZXkgdG8gdGFrZSwgb3IgdGhlIGRlYnQgaXMgYWxyZWFkeSBjb3ZlcmVkLgAAAAAADU5vdGhpbmdUb1Rha2UAAAAAAABtAAAAIk5vdGhpbmcgaXMgZHVlIHRvIHRoaXMgcGVyc29uIG5vdy4AAAAAAApOb3RoaW5nRHVlAAAAAABuAAAAMVRoZSBjbGFpbSBuZWVkcyBtb3JlIFhMTSB0aGFuIHRoZSBzaWduZXIgYWxsb3dlZC4AAAAAAAAHT3ZlckNhcAAAAABvAAAAJ1RoZSBwYXllZSBuZWVkcyBYTE0gb2YgdGhlaXIgb3duIGZpcnN0LgAAAAAITmVlZHNYbG0AAABwAAAAH1RoZSB0b2tlbiByZWZ1c2VkIHRoZSB0cmFuc2Zlci4AAAAADFRva2VuUmVmdXNlZAAAAHEAAAAZVGhlIFhMTSBidWRnZXQgaGFzIGVuZGVkLgAAAAAAAAxCdWRnZXRDbG9zZWQAAAByAAAAIVRoZSBYTE0gYnVkZ2V0IGhhcyBub3QgZW5kZWQgeWV0LgAAAAAAAApCdWRnZXRPcGVuAAAAAABz", "AAAABQAAAElBIHBheWVlIGNvbGxlY3RlZCB3aGF0IHRoZXkgd2VyZSBkdWUuIGB4bG1gIGlzIHdoYXQgdGhlIGJ1ZGdldCBnYXZlIHRoZW0uAAAAAAAAAAAAAAdDbGFpbWVkAAAAAAEAAAAHY2xhaW1lZAAAAAACAAAAAAAAAAZwYXlfdG8AAAAAABMAAAABAAAAAAAAAAN4bG0AAAAABwAAAAAAAAAC", "AAAABQAAAEVOZXcgbW9uZXkgd2FzIGFkZGVkIHRvIGEgcG9vbC4gYHJldHVybmVkYCBpcyB3aGF0IHdhcyBhYm92ZSB0aGUgZGVidC4AAAAAAAAAAAAAB0NvdW50ZWQAAAAAAQAAAAdjb3VudGVkAAAAAAMAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAEAAAAAAAAABmFtb3VudAAAAAAABwAAAAAAAAAAAAAACHJldHVybmVkAAAACwAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACUNhbmNlbGxlZAAAAAAAAAEAAAAJY2FuY2VsbGVkAAAAAAAAAAAAAAI=", "AAAABQAAAMBPbmUgYmF0Y2ggb2YgcGF5bWVudHMuIGBza2lwcGVkYCBsaXN0cyAocm93LCB0b2tlbiBlcnJvciBjb2RlKS4KVGhlcmUgaXMgb25lIGV2ZW50IHBlciBiYXRjaCBiZWNhdXNlIHRoZSBuZXR3b3JrIGxpbWl0cyBldmVudCBzaXplLCBhbmQgZWFjaCBwYXltZW50CmFscmVhZHkgaGFzIHRoZSB0b2tlbidzIG93biB0cmFuc2ZlciBldmVudC4AAAAAAAAACURlbGl2ZXJlZAAAAAAAAAEAAAAJZGVsaXZlcmVkAAAAAAAAAwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAQAAAAAAAAAEcGFpZAAAAAcAAAAAAAAAAAAAAAdza2lwcGVkAAAAA+oAAAPtAAAAAgAAAAQAAAAEAAAAAAAAAAI=", "AAAABQAAAEZBIHRhYmxlIHdhcyBwdWJsaXNoZWQuIEl0IGxvY2tzIGF0IGBsb2Nrc19hdGAgdW5sZXNzIGl0IGNoYW5nZXMgYWdhaW4uAAAAAAAAAAAACVB1Ymxpc2hlZAAAAAAAAAEAAAAJcHVibGlzaGVkAAAAAAAAAgAAAAAAAAAJZmlsZV9oYXNoAAAAAAAD7gAAACAAAAAAAAAAAAAAAAhsb2Nrc19hdAAAAAYAAAAAAAAAAg==", "AAAAAQAAADRNb25leSBmb3Igb25lIGFzc2V0IHRoYXQgaGFzIGFycml2ZWQgc2luY2UgdGhlIGxvY2suAAAAAAAAAARQb29sAAAAAgAAAAAAAAAHY291bnRlZAAAAAAHAAAAAAAAAAlkZWxpdmVyZWQAAAAAAAAH", "AAAAAQAAAAAAAAAAAAAABkNvbmZpZwAAAAAACQAAADJUaGUgcmVwYWlkIGFzc2V0cywgaW4gdGhlIG9yZGVyIGdpdmVuIGF0IGNyZWF0aW9uLgAAAAAABmFzc2V0cwAAAAAD6gAAABMAAABAU2Vjb25kcyBhZnRlciB0aGUgbG9jayBkdXJpbmcgd2hpY2ggdGhlIFhMTSBidWRnZXQgaGVscHMgcGF5ZWVzLgAAAA1idWRnZXRfcGVyaW9kAAAAAAAABgAAAAAAAAAJY2FuY2VsbGVkAAAAAAAAAQAAACRTSEEtMjU2IG9mIHRoZSBwdWJsaXNoZWQgdGFibGUgZmlsZS4AAAAJZmlsZV9oYXNoAAAAAAAD7gAAACAAAAAAAAAABGxlYWQAAAATAAAAAAAAAAhsb2Nrc19hdAAAAAYAAAAwU2Vjb25kcyBiZXR3ZWVuIHB1Ymxpc2hpbmcgYSB0YWJsZSBhbmQgaXRzIGxvY2suAAAABm5vdGljZQAAAAAABgAAAFVSZWNlaXZlcyB1bnVzZWQgYnVkZ2V0LCBtb25leSBhYm92ZSB0aGUgZGVidCwgYW5kIG1vbmV5IHNlbnQgdG8gYSBjYW5jZWxsZWQgY29udHJhY3QuAAAAAAAACXJldHVybl90bwAAAAAAABMAAAAAAAAAA3hsbQAAAAAT", "AAAAAQAAAEhPbmUgZGVidC4gYHBheV90b2AgcmVjZWl2ZXMgdGhlIG1vbmV5OyBgY2xhaW1hbnRgIHJlY29yZHMgd2hvIGl0IGlzIGZvci4AAAAAAAAAA1JvdwAAAAAGAAAATFdoYXQgdGhpcyByb3cgbmVlZHMgdG8gcmVhY2ggdGhlIHNoYXJlIHJvdW5kIG9uZSBnYXZlIHRvIG90aGVycy4gUGFpZCBmaXJzdC4AAAAIY2F0Y2hfdXAAAAAHAAAAAAAAAAhjbGFpbWFudAAAABMAAAAAAAAABWluZGV4AAAAAAAABAAAAAAAAAAEb3dlZAAAAAcAAAAAAAAABnBheV90bwAAAAAAEwAAACpBbHJlYWR5IHBhaWQgYmVmb3JlIHRoaXMgY29udHJhY3QgZXhpc3RlZC4AAAAAAAVwcmlvcgAAAAAAAAc=", "AAAAAQAAAE5UaGUgY29tbWl0bWVudCB0byBvbmUgYXNzZXQncyB0YWJsZS4gQW1vdW50cyBhcmUgaW4gdGhlIHRva2VuJ3Mgc21hbGxlc3QgdW5pdC4AAAAAAAAAAAAFVGFibGUAAAAAAAAEAAAAIFN1bSBvZiBgY2F0Y2hfdXBgIG92ZXIgYWxsIHJvd3MuAAAACGNhdGNoX3VwAAAABwAAAAAAAAAFZGVwdGgAAAAAAAAEAAAAJFN1bSBvZiBgb3dlZCAtIHByaW9yYCBvdmVyIGFsbCByb3dzLgAAAARvd2VkAAAABwAAAAAAAAAEcm9vdAAAA+4AAAAg"]),
      options
    );
  }

   static deploy<T = Client>(args: { setup: Setup; file_hash: Uint8Array; imports: Array<Import> }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    paid : this.txFromJson<bigint>,  asset : this.txFromJson<[Table, Pool]>,  claim : this.txFromJson<bigint>,  count : this.txFromJson<bigint>,  budget : this.txFromJson<bigint>,  cancel : this.txFromJson<void>,  config : this.txFromJson<Config>,  top_up : this.txFromJson<void>,  deliver : this.txFromJson<Delivery>,  deposit : this.txFromJson<bigint>,  end_budget : this.txFromJson<void>,  replace_table : this.txFromJson<void>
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
   * Build a topics filter row for the "Claimed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  claimedEventFilter(topicValues?: { pay_to?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Claimed", topicValues);
  }
  /**
   * Build a topics filter row for the "Counted" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  countedEventFilter(topicValues?: { asset?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Counted", topicValues);
  }
  /**
   * Build a topics filter row for the "Cancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  cancelledEventFilter(): string[] {
    return this.spec.eventTopicFilter("Cancelled");
  }
  /**
   * Build a topics filter row for the "Delivered" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  deliveredEventFilter(topicValues?: { asset?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Delivered", topicValues);
  }
  /**
   * Build a topics filter row for the "Published" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  publishedEventFilter(): string[] {
    return this.spec.eventTopicFilter("Published");
  }
}
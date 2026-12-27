import deployed from "../../deployments/objections.json";
import { Client } from "../generated/objections/client";
import type { Objection } from "../generated/objections/types";
import { explain, UserError } from "./errors";
import { clientOptions, server } from "./network";
import { connect, type Payer, read, type Signs, send, sendSigned } from "./repayment";

/** The contract that keeps everyone's objections, for every repayment. */
export const OBJECTIONS = deployed.contract;

const objections = (source?: Parameters<typeof clientOptions>[0]) =>
  new Client({ ...clientOptions(source), contractId: OBJECTIONS });

export type Made = Omit<Objection, "file_hash" | "made_at"> & {
  number: number;
  madeAt: Date;
  /** Whether it is about the table as it is now. The lead may have published a new one since. */
  current: boolean;
};

export type Notice = { locksAt: Date; cancelled: boolean; made: Made[] };

/** Everything people said about a repayment's table, oldest first. */
export async function readObjections(repayment: string): Promise<Notice> {
  const [config, count] = await Promise.all([
    connect(repayment).config().then(read),
    objections().count({ repayment }).then(read),
  ]);
  const starts = Array.from({ length: Math.ceil(count / 50) }, (_, i) => i * 50);
  const pages = await Promise.all(
    starts.map((start) => objections().list({ repayment, start }).then(read)),
  );
  return {
    locksAt: new Date(Number(config.locks_at) * 1000),
    cancelled: config.cancelled,
    made: pages.flat().map(({ file_hash, made_at, ...one }, number) => ({
      ...one,
      number,
      madeAt: new Date(Number(made_at) * 1000),
      current: `${file_hash}` === `${config.file_hash}`,
    })),
  };
}

/** Whoever objects. A contract that is an account can, and it needs no account entry. */
export type Signer = { address: string; signAuthEntry: Signs };

/**
 * Objects as `who`. Someone else sends it and pays the fee, so no XLM is needed. An account is,
 * because the network checks a signature against it.
 */
export async function object(
  repayment: string,
  { address, signAuthEntry }: Signer,
  text: string,
  payer: Payer,
) {
  if (address.startsWith("G")) {
    await server.getAccountEntry(address).catch((thrown: unknown) => {
      if (!String(thrown).includes("not found")) throw explain(thrown);
      throw new UserError("NoAccount");
    });
  }
  const call = objections().object({ repayment, who: address, text: text.trim() });
  return sendSigned(call, address, signAuthEntry, payer);
}

export const withdraw = (repayment: string, { address, signAuthEntry }: Signer, payer: Payer) =>
  sendSigned(objections().withdraw({ repayment, who: address }), address, signAuthEntry, payer);

/** Replies as the repayment's lead. */
export const answer = (
  lead: NonNullable<Parameters<typeof clientOptions>[0]>,
  repayment: string,
  number: number,
  text: string,
) => send(objections(lead).answer({ repayment, number, text }));

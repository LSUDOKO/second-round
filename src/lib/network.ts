import {
  type Asset,
  type Keypair,
  Networks,
  type Operation,
  rpc,
  type Transaction,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { KeypairSigner, SentTransaction, type Signer } from "@stellar/stellar-sdk/contract";
import { HORIZON_URL, RPC_URL, txLink } from "./endpoints";
import { explain, UserError } from "./errors";

export * from "./endpoints";
export const PASSPHRASE = Networks.TESTNET;
export const server = new rpc.Server(RPC_URL);

// The public network sometimes drops a connection. Asking again is safe, even for a transaction,
// because the network knows one that it already has.
const post = server.httpClient.post.bind(server.httpClient);
server.httpClient.post = async (...request) => {
  for (let tries = 1; ; tries++) {
    try {
      return await post(...request);
    } catch (error) {
      if ((error as { response?: unknown }).response || tries === 3) throw error;
      await sleep(tries * 500);
    }
  }
};

const sendTransaction = server.sendTransaction.bind(server);
server.sendTransaction = async (tx) => {
  const sent = await sendTransaction(tx);
  // If the first answer was lost, the second says "duplicate", or an error once it is final.
  const known =
    sent.status === "DUPLICATE" ||
    (sent.status === "ERROR" && (await server.getTransaction(sent.hash)).status !== "NOT_FOUND");
  return known ? { ...sent, status: "PENDING", errorResult: undefined } : sent;
};

/** What to say when a signed transaction may be on its way, but the network stopped answering. */
export function unconfirmed(error: unknown, hash: string): unknown {
  const { SendFailed, TransactionStillPending } = SentTransaction.Errors;
  if (error instanceof SendFailed) return error; // The network answered, and did not take it.
  const known = explain(error);
  const lost =
    error instanceof TransactionStillPending ||
    (known instanceof UserError && ["NetworkDown", "NetworkBusy"].includes(known.code));
  return lost ? new UserError("Unconfirmed", { cause: error }, txLink(hash)) : error;
}

export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The most a transaction may cost, in stroops. Unused resource fees are refunded. */
const MAX_FEE = "10000000";

export const contractId = (asset: Asset) => asset.contractId(PASSPHRASE);

/** Who signs a transaction and pays its fee: a key, or a person's own wallet. */
export type Source = Keypair | Signer;
export const signerOf = (source: Source): Signer =>
  "signTransaction" in source ? source : new KeypairSigner(source, PASSPHRASE);

/** Options for a generated client. Without a `source` it can only read. */
export const clientOptions = (source?: Source) => ({
  rpcUrl: RPC_URL,
  server,
  networkPassphrase: PASSPHRASE,
  fee: MAX_FEE,
  ...(source && {
    publicKey: signerOf(source).address,
    address: signerOf(source).address,
    signTransaction: signerOf(source),
  }),
});

/** Sends classic operations, or one contract operation, and waits until they are final. */
export async function submit(
  source: Source,
  operations: xdr.Operation[] | ReturnType<typeof Operation.payment>[],
  cosigners: Keypair[] = [],
  wallet?: Signer,
  records?: xdr.SorobanTransactionData,
): Promise<{ hash: string; value?: xdr.ScVal; claimableBalance?: string }> {
  const sender = signerOf(source);
  const builder = new TransactionBuilder(await server.getAccount(sender.address), {
    fee: MAX_FEE,
    networkPassphrase: PASSPHRASE,
  }).setTimeout(wallet || sender === source ? 300 : 120); // A person needs time to read.
  for (const operation of operations) builder.addOperation(operation);
  if (records) builder.setSorobanData(records);
  let tx = builder.build();
  if (records || tx.operations[0]?.type === "invokeHostFunction")
    tx = await server.prepareTransaction(tx);
  // The wallet goes first. Whatever it returns, only this exact transaction is signed and sent.
  // Each is given it without the other's signature, which would come back a second time.
  const theirs = wallet ? await signaturesFrom(wallet, tx) : [];
  tx.signatures.push(...theirs, ...(await signaturesFrom(sender, tx)));
  tx.sign(...cosigners);

  const hash = tx.hash().toHex();
  const lost = (error: unknown) => {
    throw unconfirmed(error, hash);
  };
  let sent = await server.sendTransaction(tx).catch(lost);
  for (let tries = 0; sent.status === "TRY_AGAIN_LATER" && tries < 8; tries++) {
    await sleep(3000);
    sent = await server.sendTransaction(tx).catch(lost);
  }
  if (sent.status === "TRY_AGAIN_LATER") throw new UserError("NetworkBusy");
  if (sent.status === "ERROR") throw new Error("Rejected", { cause: sent.errorResult });
  const done = await server.pollTransaction(hash, { attempts: 60 }).catch(lost);
  if (done.status === "NOT_FOUND") throw new UserError("Unconfirmed", {}, txLink(hash));
  if (done.status !== "SUCCESS") throw new Error(`Transaction ${hash} ${done.status}`);
  const left = tx.operations.findIndex(({ type }) => type === "createClaimableBalance");
  return {
    hash: sent.hash,
    value: done.returnValue,
    ...(left >= 0 && { claimableBalance: tx.getClaimableBalanceId(left) }),
  };
}

/**
 * Sends a call again if the ledger changed after the trial run, which makes the network refuse all
 * of it. Nothing happened then, so the signature is still good. Each try begins with a new trial.
 */
export async function sendAgain<T>(send: () => Promise<T>, most = 3): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await send();
    } catch (error) {
      if (tries === most || !String(error).endsWith(" FAILED")) throw error;
    }
  }
}

async function signaturesFrom({ address, signTransaction }: Signer, tx: Transaction) {
  const { signedTxXdr, error } = await signTransaction(tx.toXDR(), {
    networkPassphrase: PASSPHRASE,
    address,
  });
  if (error || !signedTxXdr) throw new UserError("WalletDeclined");
  return TransactionBuilder.fromXDR(signedTxXdr, PASSPHRASE).signatures;
}

/** Reads from Horizon, which keeps transactions for longer than the RPC does. */
export async function horizon<T>(path: string, site = HORIZON_URL): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      const response = await fetch(site + path, { signal: AbortSignal.timeout(15_000) });
      if (response.status === 404) throw new UserError("NotFound");
      if (response.ok) return (await response.json()) as T;
      throw new Error(`Horizon answered ${response.status}`);
    } catch (cause) {
      if (cause instanceof UserError) throw cause;
      if (tries === 4) throw new UserError("NetworkBusy", { cause });
      await sleep(tries * 1000);
    }
  }
}

/** The network answers for at most this many ledger entries at a time. */
const PER_CALL = 200;

/** Asks for ledger entries in as many calls as they need, all at once. */
export async function inBatches<K, T>(keys: K[], ask: (some: K[]) => Promise<T>): Promise<T[]> {
  const calls = Array.from({ length: Math.ceil(keys.length / PER_CALL) }, (_, i) =>
    ask(keys.slice(i * PER_CALL, (i + 1) * PER_CALL)),
  );
  return Promise.all(calls).catch((cause) => {
    throw new UserError("NetworkBusy", { cause });
  });
}

/** Waits until the ledger's own clock passes `time`, in seconds. */
export async function waitUntil(time: bigint): Promise<void> {
  while (BigInt((await server.getLatestLedger()).closeTime) < time) await sleep(2000);
}

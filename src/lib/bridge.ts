import { Operation, StrKey, xdr } from "@stellar/stellar-sdk";
import { fromUnits, TableError } from "./amount";
import { CIRCLE_URL } from "./endpoints";
import { explain, UserError } from "./errors";
import { toAsset } from "./file";
import { contractId, server, sleep } from "./network";
import { checkCode, connect, type Payer, read } from "./repayment";

/**
 * USDC on another chain reaches a repayment through Circle's Cross-Chain Transfer Protocol. It is
 * burned there and minted here, so nobody holds it on the way.
 * https://developers.circle.com/cctp/references/stellar
 */
export const USDC = "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
/** Circle's contract on Stellar testnet that receives the minted USDC and passes it on. */
export const FORWARDER = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
/** Circle's number for Stellar. */
export const STELLAR = 27;

/** `TokenMessengerV2`, at the same address on every one of them. */
export const MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";

const hex = (bytes: Uint8Array): `0x${string}` => `0x${bytes.toHex()}`;

/**
 * What the sender must put into `depositForBurnWithHook`. If the first two were anything else, the
 * money would be stuck for ever, so nobody should type them by hand.
 */
export function burnTerms(contract: string) {
  if (!StrKey.isValidContract(contract)) {
    throw new TableError(`"${contract}" is not a contract address. It starts with C.`);
  }
  const forwarder = hex(StrKey.decodeContract(FORWARDER));
  const recipient = new TextEncoder().encode(contract);
  const hook = new Uint8Array(32 + recipient.length);
  new DataView(hook.buffer).setUint32(28, recipient.length);
  hook.set(recipient, 32);
  return {
    destinationDomain: STELLAR,
    mintRecipient: forwarder,
    destinationCaller: forwarder,
    hookData: hex(hook),
  };
}

// Where the parts of Circle's message are. The burn's own part begins at 148.
const [SOURCE, DESTINATION, BODY] = [4, 8, 148];
const [RECIPIENT, AMOUNT, SENDER] = [BODY + 36, BODY + 68, BODY + 100];
const [FEE, HOOK] = [BODY + 164, BODY + 228];

/** What a signed message says. Circle's signature covers all of it, so it cannot be changed. */
export function parseMessage(message: Uint8Array) {
  const view = new DataView(message.buffer, message.byteOffset, message.length);
  const length = message.length >= HOOK + 32 ? view.getUint32(HOOK + 28) : 0;
  if (!length || message.length < HOOK + 32 + length) {
    throw new TableError("This transfer does not say where on Stellar its money should go.");
  }
  const forwarder = StrKey.encodeContract(message.slice(RECIPIENT, RECIPIENT + 32));
  if (view.getUint32(DESTINATION) !== STELLAR || forwarder !== FORWARDER) {
    throw new TableError("This transfer does not go to Stellar through Circle's forwarder.");
  }
  const number = (at: number) => BigInt(hex(message.slice(at, at + 32)));
  return {
    source: view.getUint32(SOURCE),
    /** Other chains count USDC in millionths, and Stellar in ten-millionths. */
    amount: (number(AMOUNT) - number(FEE)) * 10n,
    sender: hex(message.slice(SENDER + 12, SENDER + 32)),
    to: new TextDecoder().decode(message.slice(HOOK + 32, HOOK + 32 + length)),
  };
}

/**
 * Refuses a burn whose money the repayment could not use. A burn cannot be undone, so this comes
 * before the wallet is asked for anything.
 */
export async function checkTarget(contract: string, units: bigint, wasm: Uint8Array) {
  await checkCode(contract, wasm);
  const client = connect(contract);
  const { cancelled, locks_at } = read(await client.config());
  if (cancelled) throw new UserError("Cancelled");
  if (BigInt((await server.getLatestLedger()).closeTime) < locks_at)
    throw new UserError("NotLocked");
  const asset = contractId(toAsset(USDC));
  const totals = await client
    .asset({ asset })
    .then(read)
    .catch((failure: unknown) => {
      const error = explain(failure);
      if (!(error instanceof UserError && error.code === "NoTable")) throw error;
      throw new TableError(
        "This repayment does not owe test USDC, so it could not use this money.",
      );
    });
  const [{ owed }, { counted }] = totals;
  if (units > owed - counted) {
    throw new TableError(`This repayment can only take ${fromUnits(owed - counted)} more USDC.`);
  }
}

type Signed = { message: Uint8Array; attestation: Uint8Array };

/** Asks Circle for its signature on a burn. Undefined while it is waiting for the other chain. */
export async function findSigned(chain: number, burn: string): Promise<Signed | undefined> {
  if (!/^0x[0-9a-f]{64}$/i.test(burn)) {
    throw new TableError("This is not a transaction hash. It starts with 0x and has 64 more.");
  }
  const response = await fetch(`${CIRCLE_URL}/v2/messages/${chain}?transactionHash=${burn}`, {
    signal: AbortSignal.timeout(20_000),
  }).catch((cause) => {
    throw new UserError("NetworkDown", { cause });
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new UserError("NetworkBusy");
  const { messages = [] } = await response.json();
  const [first] = messages;
  if (first?.status !== "complete") return undefined;
  const bytes = (text: string) => Uint8Array.fromHex(text.slice(2));
  return { message: bytes(first.message), attestation: bytes(first.attestation) };
}

/** Waits for Circle's signature. A burn on Base or Ethereum can take 20 minutes to be final. */
export async function waitForSigned(chain: number, burn: string, tries = 60): Promise<Signed> {
  for (let i = 0; i < tries; i++) {
    const signed = await findSigned(chain, burn);
    if (signed) return signed;
    await sleep(3000);
  }
  throw new TableError("Circle has not signed this transfer yet. Try again in a few minutes.");
}

/** Mints the USDC and passes it to the repayment. Anyone can do this, because Circle signed it. */
export const bringIn = ({ message, attestation }: Signed, payer: Payer) =>
  payer(
    Operation.invokeContractFunction({
      contract: FORWARDER,
      function: "mint_and_forward",
      args: [xdr.ScVal.scvBytes(message), xdr.ScVal.scvBytes(attestation)],
    }),
  );

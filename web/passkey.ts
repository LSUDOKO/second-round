import { Keypair } from "@stellar/stellar-sdk";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { UserError } from "../src/lib/errors";
import { PASSPHRASE, RPC_URL, server } from "../src/lib/network";
import type { Signs } from "../src/lib/repayment";
import { WalletProblem } from "./wallet";

/**
 * OpenZeppelin's account contract, and the contract that checks a passkey's signature, as Smart
 * Account Kit lists them for testnet. Neither has had an outside review.
 */
const ACCOUNT_CODE = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const VERIFIER = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
/** A new account has one rule, which lets its passkey sign anything. */
const FIRST_RULE = [0];

/** The browser says this when the person closes its window, or has no passkey to offer. */
const declined = (thrown: unknown) =>
  [thrown, (thrown as Error | undefined)?.cause].some(
    (error) => (error as Error | undefined)?.name === "NotAllowedError",
  );
const asked = <T>(answer: Promise<T>) =>
  answer.catch((thrown: unknown) => {
    throw declined(thrown) ? new UserError("WalletDeclined", { cause: thrown }) : thrown;
  });

/**
 * An account that a passkey controls: a contract, so it needs no XLM and no seed phrase. This
 * browser remembers it for a week. The first time, a throwaway account pays to create it, which
 * only testnet allows. On the main network a team would have to pay.
 */
export async function openPasskey(): Promise<{ address: string; signAuthEntry: Signs }> {
  if (!window.PublicKeyCredential) {
    throw new WalletProblem("This browser cannot use passkeys. Use a wallet or a test account.");
  }
  const payer = Keypair.random();
  const kit = new SmartAccountKit({
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    accountWasmHash: ACCOUNT_CODE,
    webauthnVerifierAddress: VERIFIER,
    storage: new IndexedDBStorage(),
    deployerSecret: payer.secret(),
    indexerUrl: false,
    rpName: "Second Round",
  });
  let address = (await kit.connectWallet().catch(() => undefined))?.contractId;
  if (!address) {
    await server.fundAddress(payer.publicKey());
    const made = await asked(
      kit.createWallet("Second Round", `Testnet, ${new Date().toISOString().slice(0, 10)}`, {
        autoSubmit: true,
        forceMethod: "rpc",
      }),
    );
    if (!made.submitResult?.success) {
      throw new Error("The passkey account was not created", { cause: made.submitResult?.error });
    }
    address = made.contractId;
  }
  return {
    address,
    signAuthEntry: {
      authorize: (entry) => asked(kit.signAuthEntry(entry, { contextRuleIds: FIRST_RULE })),
    },
  };
}

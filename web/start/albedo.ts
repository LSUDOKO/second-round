import type { Signer } from "@stellar/stellar-sdk/contract";
import { UserError } from "../../src/lib/errors";
import { WalletProblem } from "../wallet";

const SITE = "https://albedo.link";
const DECLINED = -4;

/**
 * Asks Albedo one thing in a window of its own. The messages are those of `@albedo-link/intent`
 * 0.13.0, which never notices that someone closed the window and does not check who answers.
 */
async function ask(request: Record<string, string>): Promise<Record<string, string>> {
  const popup = window.open(`${SITE}/confirm`, "auth.albedo.link", "width=480,height=600");
  if (!popup) {
    throw new WalletProblem(
      "Your browser blocked the Albedo window. Allow pop-ups for this page and try again.",
    );
  }
  const id = crypto.randomUUID();
  let asked = false;
  return new Promise((resolve, reject) => {
    const end = () => {
      removeEventListener("message", hear);
      clearInterval(watching);
      popup.close();
    };
    const hear = ({ origin, source, data }: MessageEvent) => {
      if (origin !== SITE || source !== popup) return;
      if (data?.albedo && !asked) {
        asked = true;
        popup.postMessage({ __reqid: id, __albedo_intent_version: 3, ...request }, SITE);
      }
      const { __reqid, error, ...answer } = data?.albedoIntentResult ?? {};
      if (__reqid !== id) return;
      end();
      if (!error) resolve(answer);
      else if (error.code === DECLINED) reject(new UserError("WalletDeclined"));
      else reject(new WalletProblem(`Albedo could not do this. It says: ${error.message}`));
    };
    const watching = setInterval(() => {
      if (!popup.closed) return;
      end();
      reject(new UserError("WalletDeclined"));
    }, 500);
    addEventListener("message", hear);
  });
}

/** Browsers only open a window right after a click, so `ready` waits for one each time. */
export async function albedo(ready: () => Promise<void>): Promise<Signer> {
  await ready();
  const { pubkey = "" } = await ask({ intent: "public_key", token: crypto.randomUUID() });
  return {
    address: pubkey,
    signTransaction: async (xdr) => {
      await ready();
      const signed = await ask({ intent: "tx", xdr, pubkey, network: "testnet" });
      return { signedTxXdr: signed.signed_envelope_xdr ?? "", signerAddress: pubkey };
    },
  };
}

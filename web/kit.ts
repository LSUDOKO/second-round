import { Networks } from "@stellar/stellar-sdk";
import { UserError } from "../src/lib/errors";
import type { Person } from "../src/lib/story";
import { WalletProblem } from "./wallet";
import type { KitWallet } from "./wallets";

/** One module of Stellar Wallets Kit for each wallet, so the rest of the kit is never sent. */
const MODULES = {
  Klever: () =>
    import("@creit.tech/stellar-wallets-kit/modules/klever").then((kit) => new kit.KleverModule()),
  OneKey: () =>
    import("@creit.tech/stellar-wallets-kit/modules/onekey").then((kit) => new kit.OneKeyModule()),
  xBull: () =>
    import("@creit.tech/stellar-wallets-kit/modules/xbull").then((kit) => new kit.xBullModule()),
  LOBSTR: () =>
    import("@creit.tech/stellar-wallets-kit/modules/lobstr").then((kit) => new kit.LobstrModule()),
  Rabet: () =>
    import("@creit.tech/stellar-wallets-kit/modules/rabet").then((kit) => new kit.RabetModule()),
};

/** Opens a wallet that the kit knows. None of them says which network it is on. */
export async function openKit(name: KitWallet): Promise<Person> {
  const wallet = await MODULES[name]();
  if (!(await wallet.isAvailable().catch(() => false))) {
    throw new WalletProblem(
      `${name} is not available in this browser. Install it first (${new URL(wallet.productUrl).host}), or sign another way.`,
    );
  }
  // The kit turns every failure into an object, and a refusal looks like any other.
  const asked = <T>(answer: Promise<T>) =>
    answer.catch((cause: unknown) => {
      throw new UserError("WalletDeclined", { cause });
    });
  const { address } = await asked(wallet.getAddress());
  const as = { address, networkPassphrase: Networks.TESTNET };
  return {
    address,
    signAuthEntry: async (entry) => ({
      ...(await asked(wallet.signAuthEntry(entry, as))),
      signerAddress: address,
    }),
    signTransaction: async (xdr) => ({
      ...(await asked(wallet.signTransaction(xdr, as))),
      signerAddress: address,
    }),
  };
}

import type { LeadWallet } from "./wallets";

/** What the pages for the people who are owed say about a wallet. A new address costs nothing. */
export const ANY_ADDRESS =
  "It must be set to Testnet. A new address works best, because it can have no account.";

/** Lets the visitor choose between a key made in the page and one of their own wallets. */
export function SignerChoice<Name extends LeadWallet>({
  legend,
  wallets,
  about,
  wallet,
  choose,
  busy,
}: {
  legend: string;
  wallets: readonly Name[];
  about: string;
  /** Missing for a key made in the page. */
  wallet?: Name;
  choose: (wallet?: Name) => void;
  busy: boolean;
}) {
  return (
    <fieldset disabled={busy}>
      <legend>{legend}</legend>
      <label>
        <input type="radio" name="signer" checked={!wallet} onChange={() => choose()} />
        <span>
          With a throwaway key
          <small>Made in this page and forgotten when you close it.</small>
        </span>
      </label>
      {wallets.map((name) => (
        <label key={name}>
          <input
            type="radio"
            name="signer"
            checked={wallet === name}
            onChange={() => choose(name)}
          />
          <span>
            With my {name} wallet
            <small>
              {name === "Varial" && "Freighter is now called Varial. "}
              {name === "Albedo" ? "It opens in a window. There is nothing to install." : about}
            </small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

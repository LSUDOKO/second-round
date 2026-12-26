import { WALLETS, type Wallet } from "./wallets";

/** Lets the visitor choose between a key made in the page and one of their own wallets. */
export function SignerChoice({
  legend,
  wallet,
  choose,
  busy,
}: {
  legend: string;
  /** Missing for a key made in the page. */
  wallet?: Wallet;
  choose: (wallet?: Wallet) => void;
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
      {WALLETS.map((name) => (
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
              It must be set to Testnet. A new address works best, because it can have no account.
            </small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

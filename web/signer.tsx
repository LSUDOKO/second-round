/** Lets the visitor choose between a key made in the page and their own wallet. */
export function SignerChoice({
  legend,
  wallet,
  choose,
  busy,
}: {
  legend: string;
  wallet: boolean;
  choose: (wallet: boolean) => void;
  busy: boolean;
}) {
  return (
    <fieldset disabled={busy}>
      <legend>{legend}</legend>
      <label>
        <input type="radio" name="signer" checked={!wallet} onChange={() => choose(false)} />
        <span>
          With a throwaway key
          <small>Made in this page and forgotten when you close it.</small>
        </span>
      </label>
      <label>
        <input type="radio" name="signer" checked={wallet} onChange={() => choose(true)} />
        <span>
          With my Varial wallet
          <small>
            It must be set to Testnet. A new address works best, because it can have no account.
          </small>
        </span>
      </label>
    </fieldset>
  );
}

import { Asset, Claimant, Keypair, Operation } from "@stellar/stellar-sdk";
import { fromUnits, toUnits } from "./amount";
import { PASSPHRASE, server, submit, txLink } from "./network";
import type { Person, Say } from "./story";

/** As in round one of the real incident. */
const TAKE_BACK_AFTER = 182 * 24 * 60 * 60;
const AMOUNT = "25";

/**
 * Collects a claimable balance for someone who may have no account and no trustline. The sponsor
 * lends the XLM that the network reserves for both and pays the fee, so one signature is enough.
 */
export async function collectBalance(
  sponsor: Keypair,
  person: Person,
  balance: { id: string; asset: Asset },
): Promise<string> {
  const source = person.address;
  const exists = await server.getAccount(source).then(
    () => true,
    () => false,
  );
  const { hash } = await submit(
    sponsor,
    [
      Operation.beginSponsoringFutureReserves({ sponsoredId: source }),
      ...(exists ? [] : [Operation.createAccount({ destination: source, startingBalance: "0" })]),
      Operation.changeTrust({ asset: balance.asset, source }),
      Operation.endSponsoringFutureReserves({ source }),
      Operation.claimClaimableBalance({ balanceId: balance.id, source }),
    ],
    [],
    person,
  );
  return hash;
}

/** Leaves MOCK for someone the way round one did, and lets them collect it. Testnet only. */
export async function practise(person: Person, say: Say): Promise<void> {
  const [payer, issuer] = [Keypair.random(), Keypair.random()];
  const mock = new Asset("MOCK", issuer.publicKey());
  await server.fundAddress(payer.publicKey());
  const until = Math.floor(Date.now() / 1000) + TAKE_BACK_AFTER;
  const { hash, claimableBalance: id = "" } = await submit(
    payer,
    [
      Operation.createAccount({ destination: issuer.publicKey(), startingBalance: "5" }),
      Operation.createClaimableBalance({
        asset: mock,
        amount: AMOUNT,
        source: issuer.publicKey(),
        claimants: [
          new Claimant(person.address, Claimant.predicateUnconditional()),
          new Claimant(
            payer.publicKey(),
            Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(`${until}`)),
          ),
        ],
      }),
    ],
    [issuer],
  );
  say({ text: `Left ${AMOUNT} MOCK for you as a claimable balance`, link: txLink(hash) });

  await person.ready?.();
  const collected = await collectBalance(payer, person, { id, asset: mock });
  say({ text: "You signed once and collected it", link: txLink(collected) });
  const { balanceEntry } = await server.getAssetBalance(person.address, mock, PASSPHRASE);
  if (BigInt(balanceEntry?.amount ?? 0) !== toUnits(AMOUNT)) throw new Error("It did not arrive");
  say({ text: `Your address now holds ${fromUnits(toUnits(AMOUNT))} MOCK, read from the ledger` });
}

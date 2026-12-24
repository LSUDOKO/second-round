// The site's pages use this file, so it must not import the Stellar SDK.
import { toUnits } from "../lib/amount";
import { PUBLIC_HORIZON_URL } from "../lib/endpoints";
import { ASSETS, PAYER } from "./incident";

/** Money from round one that the ledger still holds for someone who has not collected it. */
export type Unclaimed = {
  id: string;
  asset: string;
  to: string;
  amount: bigint;
  /** When the payer may take it back, or undefined if its condition is of another kind. */
  takeBackFrom?: Date;
};

type Claimant = {
  destination: string;
  predicate: { unconditional?: true; not?: { abs_before_epoch?: string } };
};
export type Balance = { id: string; asset: string; amount: string; claimants: Claimant[] };

/** The payer has other balances open too, so only the two repaid assets count. */
export function toUnclaimed(balances: Balance[]): Unclaimed[] {
  const repaid = Object.values(ASSETS).map(({ name }) => name);
  return balances.flatMap(({ id, asset, amount, claimants }) => {
    const to = claimants.find((c) => c.destination !== PAYER)?.destination;
    if (!to || !repaid.includes(asset)) return [];
    const from = claimants.find((c) => c.destination === PAYER)?.predicate.not?.abs_before_epoch;
    const takeBackFrom = from ? new Date(Number(from) * 1000) : undefined;
    return [{ id, asset, to, amount: toUnits(amount), takeBackFrom }];
  });
}

/**
 * Reads every balance at once. Whoever looks for theirs then searches the answer here, so the
 * address they type is not sent to anyone.
 */
export async function readUnclaimed(): Promise<Unclaimed[]> {
  const found: Balance[] = [];
  let url = `${PUBLIC_HORIZON_URL}/claimable_balances?sponsor=${PAYER}&limit=200`;
  for (;;) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Horizon answered ${response.status}`);
    const { _embedded, _links } = await response.json();
    if (_embedded.records.length === 0) return toUnclaimed(found);
    found.push(..._embedded.records);
    url = _links.next.href;
  }
}

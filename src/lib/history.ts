import { toUnits } from "./amount";
import { UserError } from "./errors";
import { horizon } from "./network";

/** One token transfer into or out of the contract, as the ledger recorded it. */
export type Transfer = {
  id: string;
  hash: string;
  at: string;
  asset: string;
  from: string;
  to: string;
  amount: bigint;
  /** The number in the address that the money was sent to, if it had one. */
  source?: bigint;
};

type Operation = {
  id: string;
  paging_token: string;
  transaction_hash: string;
  transaction_successful: boolean;
  created_at: string;
  asset_balance_changes?: Record<string, string>[];
};
type Page = { _embedded: { records: Operation[] } };

const PER_PAGE = 200;
/** Someone with a longer history than this needs a better source than a public Horizon. */
const MOST_PAGES = 5;
const AT_ONCE = 8;

/** The transfers to or from the contract in one operation. */
function transfersIn(one: Operation, contract: string): Transfer[] {
  if (!one.transaction_successful) return [];
  return (one.asset_balance_changes ?? []).flatMap((change, i) => {
    const { from = "", to = "", amount = "0", asset_code, asset_issuer } = change;
    if (change.type !== "transfer" || (from !== contract && to !== contract)) return [];
    const source = change.destination_muxed_id;
    return {
      id: `${one.id}-${i}`,
      hash: one.transaction_hash,
      at: one.created_at,
      asset: asset_code ? `${asset_code}:${asset_issuer}` : "native",
      from,
      to,
      amount: toUnits(amount),
      ...(source && { source: BigInt(source) }),
    };
  });
}

/** The contract's transfers in one transaction. */
export async function transfersAt(hash: string, contract: string): Promise<Transfer[]> {
  const page = await horizon<Page>(`/transactions/${hash}/operations?limit=${PER_PAGE}`);
  return page._embedded.records.flatMap((one) => transfersIn(one, contract));
}

/** Every transfer to or from the contract in one account's history. */
export async function transfersOf(account: string, contract: string): Promise<Transfer[]> {
  const found: Transfer[] = [];
  let cursor = "";
  for (let page = 0; page < MOST_PAGES; page++) {
    const path = `/accounts/${account}/payments?limit=${PER_PAGE}&order=desc&cursor=${cursor}`;
    const { records } = (await horizon<Page>(path))._embedded;
    found.push(...records.flatMap((one) => transfersIn(one, contract)));
    if (records.length < PER_PAGE) break;
    cursor = records.at(-1)?.paging_token ?? "";
  }
  return found;
}

/** What each address got from the contract in one asset. */
export function received(transfers: Transfer[], contract: string, asset: string) {
  const totals = new Map<string, bigint>();
  for (const { from, to, amount, asset: token } of transfers) {
    if (from !== contract || token !== asset) continue;
    totals.set(to, (totals.get(to) ?? 0n) + amount);
  }
  return totals;
}

/**
 * Finds the contract's transfers without an index of our own. Horizon cannot list a contract's
 * history, but it shows a whole transaction to each person in it, and one delivery pays 60. So it
 * reads one person, learns about everyone paid with them, and goes on to someone still missing.
 */
export async function readTransfers(
  contract: string,
  lead: string,
  /** What the contract says each address got, for each asset. */
  recorded: { asset: string; totals: Map<string, bigint> }[],
  progress: (found: number) => void = () => {},
): Promise<Transfer[]> {
  const found = new Map<string, Transfer>();
  const asked = new Set<string>();
  const ask = async (account: string) => {
    asked.add(account);
    const transfers = await transfersOf(account, contract).catch((error: unknown) => {
      if (error instanceof UserError && error.code === "NotFound") return [];
      throw error;
    });
    for (const one of transfers) found.set(one.id, one);
    progress(found.size);
  };
  const missing = () =>
    recorded.flatMap(({ asset, totals }) => {
      const got = received([...found.values()], contract, asset);
      return [...totals]
        .filter(([account, total]) => account.startsWith("G") && got.get(account) !== total)
        .map(([account]) => account)
        .filter((account) => !asked.has(account));
    });
  await ask(lead); // The lead's history has the deposits that they made.
  for (let left = missing(); left.length; left = missing()) {
    // Neighbours in the table were probably paid together, so ask people far from each other.
    const step = Math.ceil(left.length / AT_ONCE);
    await Promise.all(left.filter((_, i) => i % step === 0).map(ask));
  }
  return [...found.values()].sort((a, b) => a.at.localeCompare(b.at));
}

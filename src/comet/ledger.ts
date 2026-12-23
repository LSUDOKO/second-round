import { toUnits } from "../lib/debts";
import { TableError } from "../lib/file";

const HORIZON = "https://horizon.stellar.org";
/** The account that made round one, and the last operation ID before the day it did. */
export const PAYER = "GCGWLP2YIOBV2RISNXBAXPD4E7QNQB2IOEHUFWICAQA2RLBTIKTUJXXD";
const BEFORE_ROUND_ONE = "279500000000000000";
const DAY = "2026-10-23";

/** Money that left the payer in round one, as the ledger recorded it. */
export type Payment = {
  /** Horizon's operation ID. Open https://horizon.stellar.org/operations/<id> to see it. */
  id: string;
  asset: string;
  to: string;
  amount: string;
  /**
   * How it was sent. A claimable balance waits for people who cannot receive yet. Here the payer
   * can take it back after 182 days, and one it took back was never a payment.
   */
  sent: "directly" | "waiting to be claimed" | "claimed" | "taken back";
};

type Operation = {
  id: string;
  type: string;
  created_at: string;
  from?: string;
  to?: string;
  amount?: string;
  asset?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_account: string;
  balance_id?: string;
  claimants?: { destination: string }[];
  asset_balance_changes?: Omit<Operation, "id">[];
};
type Balance = { asset: string; amount: string; claimants: { destination: string }[] };

async function all<T>(path: string): Promise<T[]> {
  const found: T[] = [];
  let url = `${HORIZON}${path}&limit=200`;
  for (;;) {
    const response = await fetch(url);
    if (!response.ok) throw new TableError(`Horizon answered ${response.status} for ${url}`);
    const page = (await response.json()) as {
      _embedded: { records: T[] };
      _links: { next: { href: string } };
    };
    if (page._embedded.records.length === 0) return found;
    found.push(...page._embedded.records);
    url = page._links.next.href;
  }
}

const payee = (claimants: { destination: string }[]) =>
  claimants.find((c) => c.destination !== PAYER)?.destination ?? "";
const nameOf = (o: { asset_code?: string; asset_issuer?: string }) =>
  `${o.asset_code}:${o.asset_issuer}`;
// Horizon's record of a creation has no balance ID. No two of these balances share all three.
const keyOf = (asset: string, to: string, amount: string) => `${asset} ${to} ${amount}`;

/** Reads round one from Horizon, and what has happened to its claimable balances since. */
export async function readPayments(): Promise<Payment[]> {
  const [operations, balances] = await Promise.all([
    all<Operation>(`/accounts/${PAYER}/operations?cursor=${BEFORE_ROUND_ONE}`),
    all<Balance>(`/claimable_balances?sponsor=${PAYER}`),
  ]);
  const open = new Set(balances.map((b) => keyOf(b.asset, payee(b.claimants), b.amount)));

  const takenBack = new Set<string>();
  for (const op of operations) {
    if (op.type !== "claim_claimable_balance" || op.source_account !== PAYER) continue;
    for (const { id } of await all<Operation>(
      `/claimable_balances/${op.balance_id}/operations?order=asc`,
    )) {
      takenBack.add(id);
    }
  }
  return toPayments(operations, open, takenBack);
}

export function toPayments(
  operations: Operation[],
  open: Set<string>,
  takenBack: Set<string>,
): Payment[] {
  return operations.flatMap((op): Payment[] => {
    if (!op.created_at.startsWith(DAY) || op.source_account !== PAYER) return [];
    if (op.type === "create_claimable_balance") {
      const [asset, to, amount] = [op.asset ?? "", payee(op.claimants ?? []), op.amount ?? ""];
      const waiting = open.has(keyOf(asset, to, amount)) ? "waiting to be claimed" : "claimed";
      return [
        { id: op.id, asset, to, amount, sent: takenBack.has(op.id) ? "taken back" : waiting },
      ];
    }
    // Contracts are paid by calling the token, so the payment is listed inside the operation.
    const moves = op.type === "payment" ? [op] : (op.asset_balance_changes ?? []);
    return moves
      .filter((move) => move.from === PAYER && move.asset_code)
      .map(({ to = "", amount = "", ...move }) => ({
        id: op.id,
        asset: nameOf(move),
        to,
        amount,
        sent: "directly",
      }));
  });
}

/** What each address received of each asset. Money still waiting for someone is theirs. */
export function received(payments: Payment[]): Map<string, bigint> {
  const totals = new Map<string, bigint>();
  for (const { asset, to, amount, sent } of payments) {
    if (sent === "taken back") continue;
    const key = `${asset} ${to}`;
    totals.set(key, (totals.get(key) ?? 0n) + toUnits(amount));
  }
  return totals;
}

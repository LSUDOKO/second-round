import { toUnits } from "./amount";
import { HORIZON_URL, PUBLIC_HORIZON_URL } from "./endpoints";
import { UserError } from "./errors";
import { TableError, type TableFile, toAddress } from "./file";
import { horizon } from "./network";

/** Which payments count as the earlier round. Both days are included, in UTC. */
export type Round = { payers: string[]; from: string; to: string };

/** Money that left a payer in the earlier round, as the ledger recorded it. */
export type Payment = {
  /** Horizon's operation ID. Open https://horizon.stellar.org/operations/<id> to see it. */
  id: string;
  asset: string;
  to: string;
  amount: string;
  /**
   * How it was sent. A claimable balance waits for people who cannot receive yet. The payer can
   * often take it back later, and one it took back was never a payment.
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
  asset_type?: string;
  account?: string;
  funder?: string;
  starting_balance?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_account: string;
  balance_id?: string;
  claimants?: { destination: string }[];
  asset_balance_changes?: Omit<Operation, "id">[];
};
type Balance = { asset: string; amount: string; claimants: { destination: string }[] };

/** The most pages that one account may need, so that a busy exchange does not take for ever. */
const PAGES = 200;

/** Reads a list page by page until it ends, or until `enough` says so. */
async function all<T>(site: string, path: string, enough = (_: T[]) => false): Promise<T[]> {
  const found: T[] = [];
  let next = `${path}${path.includes("?") ? "&" : "?"}limit=200`;
  for (let page = 0; page < PAGES; page++) {
    const { _embedded, _links } = await horizon<{
      _embedded: { records: T[] };
      _links: { next: { href: string } };
    }>(next, site);
    found.push(..._embedded.records);
    if (_embedded.records.length === 0 || enough(_embedded.records)) return found;
    const { pathname, search } = new URL(_links.next.href);
    next = pathname + search;
  }
  throw new TableError("This account has too many operations since that day to read them all.");
}

const nameOf = (o: { asset_type?: string; asset_code?: string; asset_issuer?: string }) =>
  o.asset_type === "native" ? "native" : `${o.asset_code}:${o.asset_issuer}`;
// Horizon's record of a creation has no balance ID, so an open one is found by these three.
const keyOf = (asset: string, to: string, amount: string) => `${asset} ${to} ${amount}`;

/** Reads the earlier round from Horizon, and what has happened to its claimable balances since. */
export async function readPayouts(
  { payers, from, to }: Round,
  network: TableFile["network"],
): Promise<Payment[]> {
  for (const day of [from, to]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) {
      throw new TableError(`"${day}" is not a day. Write it as 2026-10-23.`);
    }
  }
  if (from > to) throw new TableError("The first day is after the last day.");
  const site = network === "public" ? PUBLIC_HORIZON_URL : HORIZON_URL;
  const found = await Promise.all(
    payers.map(async (payer) => {
      if (toAddress(payer).startsWith("C")) {
        throw new TableError(`${payer} is a contract. Horizon only lists what accounts paid.`);
      }
      const [operations, balances] = await Promise.all([
        all<Operation>(site, `/accounts/${payer}/operations?order=desc`, (page) =>
          page.some((op) => op.created_at.slice(0, 10) < from),
        ),
        all<Balance>(site, `/claimable_balances?sponsor=${payer}`),
      ]).catch((error: unknown) => {
        if (!(error instanceof UserError && error.code === "NotFound")) throw error;
        throw new TableError(`${payer} is not an account on this network.`);
      });
      const open = new Set(balances.map((b) => keyOf(b.asset, payee(b, payer), b.amount)));
      const takenBack = new Set<string>();
      for (const op of operations) {
        if (op.type !== "claim_claimable_balance" || op.source_account !== payer) continue;
        const path = `/claimable_balances/${op.balance_id}/operations?order=asc`;
        for (const { id } of await all<Operation>(site, path)) takenBack.add(id);
      }
      const during = operations.filter(({ created_at }) => {
        const day = created_at.slice(0, 10);
        return day >= from && day <= to;
      });
      return toPayments(payer, during.reverse(), open, takenBack);
    }),
  );
  return found.flat();
}

const payee = ({ claimants = [] }: { claimants?: { destination: string }[] }, payer: string) =>
  claimants.find(({ destination }) => destination !== payer)?.destination ?? "";

export function toPayments(
  payer: string,
  operations: Operation[],
  open: Set<string>,
  takenBack: Set<string>,
): Payment[] {
  return operations.flatMap((op): Payment[] => {
    if (op.type === "create_claimable_balance") {
      if (op.source_account !== payer) return [];
      const [asset, to, amount] = [op.asset ?? "", payee(op, payer), op.amount ?? ""];
      const waiting = open.has(keyOf(asset, to, amount)) ? "waiting to be claimed" : "claimed";
      return [
        { id: op.id, asset, to, amount, sent: takenBack.has(op.id) ? "taken back" : waiting },
      ];
    }
    if (op.type === "create_account") {
      if (op.funder !== payer) return [];
      const [to = "", amount = ""] = [op.account, op.starting_balance];
      return [{ id: op.id, asset: "native", to, amount, sent: "directly" }];
    }
    // Contracts are paid by calling the token, so the payment is listed inside the operation.
    const moves = op.type.includes("payment") ? [op] : (op.asset_balance_changes ?? []);
    return moves
      .filter((move) => move.from === payer)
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

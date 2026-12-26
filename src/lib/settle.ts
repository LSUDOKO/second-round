import { fromUnits } from "./amount";
import type { Debt, Incident } from "./debts";
import { TableError } from "./file";
import { type Payment, type Round, readPayouts, received } from "./payouts";

/** Fills in what each person already got. */
export function settle(debts: Debt[], payments: Payment[]): Debt[] {
  const got = received(payments);
  const owedAt = new Map<string, bigint>();
  for (const { asset, payTo, owed } of debts) {
    const key = `${asset} ${payTo}`;
    owedAt.set(key, (owedAt.get(key) ?? 0n) + owed);
  }
  const passed = new Map<string, bigint>();
  return debts.map((debt) => {
    const key = `${debt.asset} ${debt.payTo}`;
    // An address can serve two people. The ledger shows one sum for both, so it is split by what
    // each is owed. Everyone's part ends where the next one's begins, in the order of the list, so
    // rounding loses nothing.
    const upTo = (sum: bigint) => ((got.get(key) ?? 0n) * sum) / (owedAt.get(key) || 1n);
    const before = passed.get(key) ?? 0n;
    passed.set(key, before + debt.owed);
    const paid = upTo(before + debt.owed) - upTo(before);
    return { ...debt, paid };
  });
}

/**
 * The share of the debt that the earlier round reached: the lowest one that nobody was paid more
 * than, apart from rounding. The largest payment is the least rounded, so it is tried first.
 */
export function shareOf(debts: Debt[]): { paid: bigint; of: bigint } {
  let share = { paid: 0n, of: 1n };
  for (const { owed, paid } of debts.toSorted((a, b) => (a.paid < b.paid ? 1 : -1))) {
    if (paid - (owed * share.paid) / share.of > 1n) share = { paid, of: owed };
  }
  return share.paid > share.of ? { paid: 1n, of: 1n } : share;
}

export type Built = { incident: Incident; debts: Debt[]; notes: string[] };

/**
 * Makes the records for a table from a list of debts. The ledger says what was already paid, so
 * the lead cannot forget it or get it wrong. `notes` are things that only a person can judge.
 */
export async function fromLedger(
  about: Omit<Incident, "roundOne">,
  owed: Debt[],
  round?: Round,
): Promise<Built> {
  if (!owed.length) throw new TableError("The list of debts is empty.");
  if (!round) return { ...toRecords(about, owed), notes: [] };
  if (owed.some(({ paid }) => paid > 0n)) {
    throw new TableError("Leave out the paid column, because the ledger will fill it in.");
  }
  const payments = await readPayouts(round, about.network);
  const days = round.from === round.to ? round.from : `${round.from} to ${round.to}`;
  const sources = [...about.sources, `Payments by ${round.payers.join(", ")}, ${days}, in UTC`];
  const debts = settle(owed, payments);
  return { ...toRecords({ ...about, sources }, debts), notes: notes(debts, payments) };
}

function toRecords(about: Omit<Incident, "roundOne">, debts: Debt[]) {
  const assets = [...new Set(debts.map(({ asset }) => asset))];
  const roundOne = Object.fromEntries(
    assets.map((asset) => {
      const { paid, of } = shareOf(debts.filter((debt) => debt.asset === asset));
      return [asset, { paid: fromUnits(paid), of: fromUnits(of) }];
    }),
  );
  return { incident: { ...about, roundOne }, debts };
}

/** What does not fit the picture of one earlier round that paid everyone the same share. */
export function notes(debts: Debt[], payments: Payment[]): string[] {
  const found: string[] = [];
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  for (const asset of new Set(debts.map((debt) => debt.asset))) {
    const code = asset.split(":")[0];
    const mine = debts.filter((debt) => debt.asset === asset);
    const listed = new Set(mine.map(({ payTo }) => payTo));
    const paid = mine.filter((debt) => debt.paid > 0n);
    if (!paid.length) {
      found.push(`${code}: these accounts paid nobody on the list in those days`);
      continue;
    }
    const strangers = [...received(payments).keys()]
      .filter((key) => key.startsWith(`${asset} `))
      .map((key) => key.slice(asset.length + 1))
      .filter((to) => !listed.has(to));
    if (strangers.length) {
      const who = count(strangers.length, "address was", "addresses were");
      found.push(`${code}: ${who} paid but not on the list, such as ${strangers[0]}`);
    }
    const over = paid.filter((debt) => debt.paid > debt.owed);
    if (over.length) {
      const who = count(over.length, "person got", "people got");
      found.push(`${code}: ${who} more than they were owed, such as ${over[0]?.claimant}`);
    }
    const share = shareOf(mine);
    const reached = paid.filter((d) => d.paid + 1n >= (d.owed * share.paid) / share.of);
    if (reached.length * 2 < paid.length) {
      const percent = Number((share.paid * 10_000n) / share.of) / 100;
      found.push(
        `${code}: only ${reached.length} of the ${paid.length} people who were paid reached ` +
          `${percent}%. Everyone else will be brought up to that first. Check that this is right`,
      );
    }
  }
  return found;
}

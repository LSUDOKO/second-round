/** An address that did not receive what it should have. */
export type WrongTotal = { address: string; expected: bigint; received: bigint };

/**
 * Compares what each address should have received with what it did. The ledger shows one total for
 * an address, so people who share one are added up first.
 */
export function wrongTotals(
  rows: { payTo: string }[],
  expected: bigint[],
  received: Map<string, bigint>,
): WrongTotal[] {
  const totals = new Map([...received.keys()].map((address) => [address, 0n]));
  for (const [i, { payTo }] of rows.entries()) {
    totals.set(payTo, (totals.get(payTo) ?? 0n) + (expected[i] ?? 0n));
  }
  return [...totals]
    .map(([address, total]) => ({
      address,
      expected: total,
      received: received.get(address) ?? 0n,
    }))
    .filter((one) => one.expected !== one.received);
}

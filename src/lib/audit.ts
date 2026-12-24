import { shares } from "../reference/calculator";
import { fromUnits } from "./amount";
import { toAsset } from "./file";
import { readTransfers, received, type Transfer } from "./history";
import { PASSPHRASE, server } from "./network";
import { checkRepayment } from "./repayment";
import { readState } from "./state";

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

/** One thing that was checked, and what was found. */
export type Finding = { claim: string; ok: boolean; detail: string };
export type Audit = { findings: Finding[]; transfers: Transfer[] };

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;

/**
 * Checks a repayment from public records alone. The contract's own words are compared with the
 * ledger's transfers, and with a calculator that shares no code with the contract or our client.
 */
export async function audit(
  contract: string,
  tableText: string,
  wasm: Uint8Array,
  progress?: (found: number) => void,
): Promise<Audit> {
  const { config, table } = await checkRepayment(contract, tableText, wasm);
  const pools = await readState(contract, table);
  const recorded = table.assets.map(({ asset, rows }, i) => {
    const totals = new Map<string, bigint>();
    for (const [row, { payTo }] of rows.entries()) {
      const paid = pools[i]?.paid[row] ?? 0n;
      if (paid) totals.set(payTo, (totals.get(payTo) ?? 0n) + paid);
    }
    return { asset, totals };
  });
  const [transfers, ...balances] = await Promise.all([
    readTransfers(contract, config.lead, recorded, progress),
    ...table.assets.map(({ asset }) =>
      server.getAssetBalance(contract, toAsset(asset), PASSPHRASE),
    ),
  ]);

  const findings: Finding[] = [
    { claim: "The contract runs our published code", ok: true, detail: "Compared byte by byte" },
    {
      claim: "The table is the one that the contract names",
      ok: true,
      detail: `SHA-256 ${config.file_hash.toHex().slice(0, 16)}`,
    },
  ];
  for (const [i, { asset, rows }] of table.assets.entries()) {
    const code = asset.split(":")[0];
    const pool = pools[i];
    const totals = recorded[i]?.totals ?? new Map<string, bigint>();
    if (!pool) continue;

    const got = received(transfers, contract, asset);
    // Money that nobody is owed goes back to this address, which is not a payment to a person.
    if (!rows.some(({ payTo }) => payTo === config.return_to)) got.delete(config.return_to);
    // Horizon has no history for a contract, so a payment to one cannot be looked up this way.
    const hidden = [...totals.keys()].filter((to) => to.startsWith("C") && !got.has(to));
    const wrong = wrongTotals(
      [...totals.keys()].map((payTo) => ({ payTo })),
      [...totals.values()],
      got,
    ).filter(({ address }) => !hidden.includes(address));
    const sent = transfers.filter((one) => one.from === contract && one.asset === asset);
    const transactions = new Set(sent.map(({ hash }) => hash)).size;
    findings.push({
      claim: `The ledger shows every ${code} payment that the contract says it made`,
      ok: wrong.length === 0,
      detail: wrong.length
        ? `Different for ${wrong.map(({ address }) => address).join(", ")}`
        : `${got.size} paid in ${count(transactions, "transaction")}${
            hidden.length ? `. ${count(hidden.length, "payment")} to contracts not looked up` : ""
          }`,
    });

    const expected = shares(JSON.parse(tableText), asset, pool.counted);
    const waiting = new Set(pool.waiting.map(({ row }) => row));
    const unfair = rows.flatMap(({ claimant }, row) => {
      const share = expected[row] ?? 0n;
      const paid = pool.paid[row] ?? 0n;
      return paid === share || (paid < share && waiting.has(row)) ? [] : [claimant];
    });
    findings.push({
      claim: `Everyone paid in ${code} got the share that a separate calculator gives`,
      ok: unfair.length === 0,
      detail: unfair.length
        ? `Different for ${unfair.join(", ")}`
        : `${count(rows.length, "row")}, ${waiting.size} still waiting`,
    });

    const held = BigInt(balances[i]?.balanceEntry?.amount ?? 0);
    const left = pool.counted - pool.delivered;
    findings.push({
      claim: `The ${code} that has not been sent yet is in the contract`,
      ok: held >= left,
      detail: `${fromUnits(left)} to send, ${fromUnits(held)} held`,
    });
  }
  return { findings, transfers };
}

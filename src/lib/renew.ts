import { Contract, type Keypair, Operation, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { TableError, type TableFile } from "./file";
import { inBatches, server, submit } from "./network";
import { checkCode, toPools } from "./repayment";
import { paidKeys, readPools } from "./state";

/** The longest the network keeps a record without a renewal, in ledgers. It is about 180 days. */
const LONGEST = 3_110_400 - 1;
const SECONDS_A_LEDGER = 5;
/** One transaction may change 200 records. */
const AT_ONCE = 200;

/**
 * Keeps every record of a repayment for as long as the network allows. Anyone may do this. It
 * changes no amount: it only pays the network to hold on to the records.
 */
export async function renew(
  contract: string,
  table: TableFile,
  wasm: Uint8Array,
  payer: Keypair,
): Promise<{ hashes: string[]; until: Date }> {
  await checkCode(contract, wasm);
  // This fails if the network has archived a record, because only one that is live can be renewed.
  const pools = await readPools(contract, table);
  const own = new Contract(contract).getFootprint();
  const [instance] = (await server.getLedgerEntries(own)).entries;
  const paid = toPools(table).flatMap((pool, i) =>
    paidKeys(contract, pool).filter((_, row) => pools[i]?.paid[row]),
  );
  const keys = [own, codeKey(instance?.val), ...paid];

  const hashes: string[] = [];
  const extend = Operation.extendFootprintTtl({ extendTo: LONGEST });
  for (let from = 0; from < keys.length; from += AT_ONCE) {
    const records = new SorobanDataBuilder().setReadOnly(keys.slice(from, from + AT_ONCE)).build();
    hashes.push((await submit(payer, [extend], [], undefined, records)).hash);
  }
  const answers = await inBatches(keys, (some) => server.getLedgerEntries(...some));
  const ends = answers.flatMap(({ entries }) => entries.map((one) => one.liveUntilLedgerSeq ?? 0));
  const left = Math.min(...ends) - (answers[0]?.latestLedger ?? 0);
  return { hashes, until: new Date(Date.now() + left * SECONDS_A_LEDGER * 1000) };
}

/** The key of the code that a contract runs, which the network can archive as well. */
function codeKey(entry?: xdr.LedgerEntryData): xdr.LedgerKey {
  const value = entry?.type === "contractData" ? entry.contractData.val : undefined;
  const code = value?.type === "scvContractInstance" ? value.instance.executable : undefined;
  if (code?.type !== "contractExecutableWasm") throw new TableError("This contract has no code.");
  return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: code.value }));
}

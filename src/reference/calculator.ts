/**
 * A second, separate calculation of who should have received what.
 *
 * It shares no code with src/lib or the contract, so that one mistake cannot hide in both.
 * It works on whole assets at a time and hands out money in the order the rule describes.
 */
type Entry = { claimant: string; owed: string; prior: string; catchUp: string };

/** `file` is the published table as parsed JSON. Returns one amount per row. */
export function shares(
  file: { assets: { asset: string; rows: Entry[] }[] },
  asset: string,
  newMoney: bigint,
): bigint[] {
  const entries = file.assets.find((a) => a.asset === asset)?.rows ?? [];
  const behind = entries.map((e) => BigInt(e.catchUp));
  const after = entries.map((e, i) => BigInt(e.owed) - BigInt(e.prior) - (behind[i] ?? 0n));

  const allBehind = behind.reduce((sum, n) => sum + n, 0n);
  const allAfter = after.reduce((sum, n) => sum + n, 0n);
  if (newMoney > allBehind + allAfter) throw new RangeError("That is more than the debt");

  // Stage one: the skipped people, until all of them are level.
  if (newMoney <= allBehind) {
    return behind.map((need) => (allBehind === 0n ? 0n : (need * newMoney) / allBehind));
  }
  // Stage two: they are level, and everyone shares what is left.
  const left = newMoney - allBehind;
  return after.map((need, i) => (behind[i] ?? 0n) + (need * left) / allAfter);
}

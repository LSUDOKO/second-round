import { expect, test } from "bun:test";
import { PARTS, shatter } from "../../web/shards";
import { TESTNET } from "../../web/tables";

const shards = shatter();

test("the pieces make up the whole coin", () => {
  expect(shards.length).toBeGreaterThan(25);
  const points = shards.flatMap(({ corners }) => corners.map(({ at }) => at));
  for (const [x, y] of points) expect(Math.hypot(x - 0.5, y - 0.5)).toBeLessThan(0.5001);
  expect(shards.reduce((sum, { area }) => sum + area, 0)).toBeCloseTo(1);
});

test("each part of the coin is as large as its part of the money", () => {
  PARTS.forEach((share, part) => {
    const drawn = shards.filter((shard) => shard.part === part);
    const area = drawn.reduce((sum, shard) => sum + shard.area, 0);
    expect(Math.abs(area - share)).toBeLessThan(0.025);
  });
  // The amounts are those of the published testnet table.
  const [debts] = TESTNET.table.assets;
  if (!debts) throw new Error("The testnet table is empty");
  const owed = debts.rows.reduce((sum, row) => sum + row.owed, 0n);
  expect(Number(owed - debts.owed) / Number(owed)).toBe(PARTS[0]);
  expect(Number(debts.catchUp) / Number(owed)).toBe(PARTS[1]);
});

test("neighbours agree about the edge between them", () => {
  shards.forEach(({ corners }, own) => {
    for (const { beyond } of corners) {
      if (beyond < 0) continue;
      expect(shards[beyond]?.corners.some((corner) => corner.beyond === own)).toBe(true);
    }
  });
});

/** A point on the coin, from 0 to 1 across its square. */
type Point = readonly [x: number, y: number];
/** A corner, with the shard on the other side of the edge that starts here. -1 is the rim. */
type Corner = { at: Point; beyond: number };

export type Shard = {
  corners: Corner[];
  centre: Point;
  area: number;
  /** When it comes back: round one, the catch-up, the shared part, or not yet. */
  part: Part;
};
export type Part = 0 | 1 | 2 | 3;

/**
 * How much of the coin each part is. These are the amounts of the published testnet repayment:
 * 400 is owed, round one paid 80, the catch-up 80 and the shared part 120. 120 is still missing.
 */
export const PARTS = [0.2, 0.2, 0.3, 0.3] as const;

/** Where the coin was hit. The pieces are smallest here, and this is the side that stays open. */
const HIT: Point = [0.66, 0.31];
const RINGS = [
  [0.05, 4],
  [0.14, 7],
  [0.27, 9],
  [0.43, 10],
  [0.62, 11],
] as const;

/** Repeatable noise, so the coin breaks the same way every time. */
function noise(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647 - 0.5;
  };
}

/** Breaks the coin into the cells nearest to each of a set of points around the hit. */
export function shatter(seed = 2981): Shard[] {
  const jitter = noise(seed);
  const sites = RINGS.flatMap(([radius, count]) =>
    Array.from({ length: count }, (_, i): Point => {
      const angle = ((i + jitter() * 0.7) / count) * 2 * Math.PI + radius * 9;
      const reach = radius * (1 + jitter() * 0.35);
      return [HIT[0] + Math.cos(angle) * reach, HIT[1] + Math.sin(angle) * reach];
    }),
  );
  const rim = Array.from({ length: 72 }, (_, i): Corner => {
    const angle = (i / 72) * 2 * Math.PI;
    return { at: [0.5 + Math.cos(angle) / 2, 0.5 + Math.sin(angle) / 2], beyond: -1 };
  });

  const cells = sites
    .map((site, own) =>
      sites.reduce(
        (cell, other, index) => (index === own ? cell : cut(cell, site, other, index)),
        rim,
      ),
    )
    .map((corners, site) => ({ site, corners, ...measure(corners) }))
    .filter(({ area }) => area > 0.0004);

  // Going round clockwise from three o'clock, so the piece still missing is one open side.
  const turn = ([x, y]: Point) => (Math.atan2(y - 0.5, x - 0.5) + 2 * Math.PI) % (2 * Math.PI);
  const total = cells.reduce((sum, { area }) => sum + area, 0);
  const ordered = cells.toSorted((a, b) => turn(a.centre) - turn(b.centre));
  const place = new Map(ordered.map(({ site }, index) => [site, index]));
  let before = 0;
  return ordered.map(({ corners, centre, area }) => {
    const middle = (before + area / 2) / total;
    before += area;
    return {
      corners: corners.map(({ at, beyond }) => ({ at, beyond: place.get(beyond) ?? -1 })),
      centre,
      area: area / total,
      part: (middle < 0.2 ? 0 : middle < 0.4 ? 1 : middle < 0.7 ? 2 : 3) as Part,
    };
  });
}

/** Keeps the side of a cell that is nearer to its own site than to the other one. */
function cut(cell: Corner[], [ax, ay]: Point, [bx, by]: Point, other: number): Corner[] {
  const side = ([x, y]: Point) => (x - (ax + bx) / 2) * (bx - ax) + (y - (ay + by) / 2) * (by - ay);
  return cell.flatMap((from, i) => {
    const to = cell[(i + 1) % cell.length] as Corner;
    const [a, b] = [side(from.at), side(to.at)];
    const kept = a <= 0 ? [from] : [];
    if (a <= 0 === b <= 0) return kept;
    const t = a / (a - b);
    const at: Point = [
      from.at[0] + (to.at[0] - from.at[0]) * t,
      from.at[1] + (to.at[1] - from.at[1]) * t,
    ];
    return [...kept, { at, beyond: a <= 0 ? other : from.beyond }];
  });
}

function measure(corners: Corner[]): { area: number; centre: Point } {
  let [twice, x, y] = [0, 0, 0];
  corners.forEach(({ at: [ax, ay] }, i) => {
    const [bx, by] = (corners[(i + 1) % corners.length] as Corner).at;
    const cross = ax * by - bx * ay;
    twice += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  });
  return { area: Math.abs(twice / 2), centre: [x / (3 * twice), y / (3 * twice)] };
}

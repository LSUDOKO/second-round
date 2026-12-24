import type { CSSProperties } from "react";
import coin from "./art/coin.webp";
import { type Shard, shatter } from "./shards";
import { PEOPLE } from "./tables";

export const SHARDS = shatter();

/** What each person got in each part, in the published testnet repayment. Each is owed 100. */
export const PAID = [
  [40, 0, 30],
  [40, 0, 30],
  [0, 40, 30],
  [0, 40, 30],
] as const;

const css = (value: number) => `${(value * 100).toFixed(3)}%`;

/** A piece of the coin picture, no larger than it has to be. */
function Piece({ corners, centre, part }: Shard) {
  const xs = corners.map(({ at }) => at[0]);
  const ys = corners.map(({ at }) => at[1]);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const style: CSSProperties = {
    left: css(left),
    top: css(top),
    width: css(width),
    height: css(height),
    clipPath: `polygon(${corners
      .map(({ at: [x, y] }) => `${css((x - left) / width)} ${css((y - top) / height)}`)
      .join(", ")})`,
    transformOrigin: `${css((centre[0] - left) / width)} ${css((centre[1] - top) / height)}`,
    backgroundImage: `url(${coin})`,
    backgroundSize: `${css(1 / width)} ${css(1 / height)}`,
    backgroundPosition: `${css(left / (1 - width))} ${css(top / (1 - height))}`,
  };
  return <i className="shard" data-part={part} style={style} />;
}

/** The cracks between pieces that are both back. A crack closes when the later one arrives. */
function seams(part: number) {
  return SHARDS.flatMap((shard, own) =>
    shard.corners.flatMap(({ at, beyond }, i) => {
      const other = SHARDS[beyond];
      const to = shard.corners[(i + 1) % shard.corners.length]?.at;
      if (!other || !to || beyond < own || Math.max(shard.part, other.part) !== part) return [];
      return [`M${at.map((v) => (v * 100).toFixed(2))}L${to.map((v) => (v * 100).toFixed(2))}`];
    }),
  ).join("");
}
const SEAMS = [0, 1, 2].map(seams);

/**
 * The coin, and the four people it belongs to. It starts whole for the opening, and `motion.ts`
 * breaks it and brings it back as the page scrolls. Everything here is also said in words.
 */
export function Stage() {
  return (
    <div className="stage" aria-hidden="true">
      <div className="space">
        <div className="coin">
          <svg className="seams" aria-hidden="true" viewBox="0 0 100 100">
            <circle className="outline" cx="50" cy="50" r="49.6" />
            {SEAMS.map((d, part) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts never change
              <path key={part} data-part={part} d={d} />
            ))}
          </svg>
          <img className="whole-coin" src={coin} alt="" width="960" height="960" />
          {SHARDS.map((shard) => (
            <Piece key={shard.centre.join()} {...shard} />
          ))}
        </div>
      </div>
      <div className="tally">
        <ol className="people">
          {PEOPLE.map((name, person) => (
            <li key={name}>
              <span className="who">{name}</span>
              <span className="bar">
                <span className="fill">
                  {PAID[person]?.map((amount, part) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: the parts never change
                      key={part}
                      data-part={part}
                      className={part ? "here" : "before"}
                      style={{ width: `${amount}%` }}
                    />
                  ))}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p>
          <span className="count">280</span> of 400 MOCK is back
        </p>
      </div>
    </div>
  );
}

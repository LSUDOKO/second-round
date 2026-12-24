import coin from "./art/coin.webp";
import { PEOPLE } from "./tables";

/** What each person got in each part, in the published testnet repayment. Each is owed 100. */
export const PAID = [
  [40, 0, 30],
  [40, 0, 30],
  [0, 40, 30],
  [0, 40, 30],
] as const;

/**
 * The coin, and the four people it belongs to. It starts whole for the opening, and `motion.ts`
 * breaks it and brings it back as the page scrolls. Everything here is also said in words.
 */
export function Stage() {
  return (
    <div className="stage" aria-hidden="true">
      <div className="space">
        <div className="coin">
          <canvas className="pieces" />
          <img className="whole-coin" src={coin} alt="" width="960" height="960" />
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

import { money, PEOPLE, TESTNET } from "./tables";
import { Bar, Key, ReadingStatus, useLive } from "./ui";

const { table } = TESTNET;

/** The published repayment, read from testnet while the visitor watches. */
export function Now() {
  const [reading, retry] = useLive();
  return (
    <section id="live">
      <h2>The testnet repayment, live</h2>
      <p>
        Four throwaway accounts are each owed 100 MOCK, which is pretend money. An earlier round
        paid Ana and Ben 40 and skipped Cam and Dee. When money came back, Cam and Dee were brought
        level first.
      </p>
      {table.assets.map((debts, number) => {
        const pool = reading.state === "ready" ? reading.live.pools[number] : undefined;
        return (
          <ol key={debts.asset} className="people">
            {debts.rows.map((row, i) => {
              const paid = pool?.paid[i];
              return (
                <li key={row.claimant}>
                  <span className="who">{PEOPLE[i]}</span>
                  <Bar {...row} paid={paid} level={debts.level} />
                  <span className="sum">
                    {paid === undefined
                      ? `${money(row.prior)} before`
                      : `${money(row.prior + paid)} of ${money(row.owed)} ${debts.code}`}
                  </span>
                </li>
              );
            })}
          </ol>
        );
      })}
      <Key show={["before", "here", "level"]} />
      <ReadingStatus reading={reading} retry={retry} />
      <p>
        <a href="/repayment/">See the whole table and what the next deposit would pay</a>
      </p>
    </section>
  );
}

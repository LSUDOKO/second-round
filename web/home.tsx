import { type FormEvent, useRef, useState } from "react";
import { wrong } from "./address";
import { type Account, type Live, type LivePool, readAccount, readLive } from "./chain";
import { Entry } from "./entry";
import { type Debts, money, PEOPLE, short, TESTNET } from "./tables";
import { Bar, Key, mount, ReadingStatus, useLive } from "./ui";

const { table } = TESTNET;

type Found = { debts: Debts; pool: number; index: number; account?: Account };
type Result =
  | { state: "problem"; text: string }
  | { state: "loading" }
  | { state: "failed"; address: string; found: Found[] }
  | { state: "found"; address: string; found: Found[]; live: Live };

const search = (address: string): Found[] =>
  table.assets.flatMap((debts, pool) =>
    debts.rows.flatMap((row, index) =>
      row.claimant === address || row.payTo === address ? [{ debts, pool, index }] : [],
    ),
  );

function LookUp() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result>();
  const latest = useRef(0);

  const lookUp = async (typed: string) => {
    const address = typed.trim().toUpperCase();
    const mine = ++latest.current;
    const show = (next: Result) => mine === latest.current && setResult(next);
    const problem = wrong(address);
    setText(problem && address.startsWith("S") ? "" : address);
    if (problem) return show({ state: "problem", text: problem });

    const found = search(address);
    if (!found.length) {
      return show({
        state: "problem",
        text: "This address is not in the testnet table, so nothing is owed to it here. If you typed it, check it for mistakes.",
      });
    }
    show({ state: "loading" });
    try {
      const [live, ...accounts] = await Promise.all([
        readLive(),
        ...found.map(({ debts, index }) => {
          const payTo = debts.rows[index]?.payTo ?? "";
          return payTo.startsWith("G") ? readAccount(payTo) : undefined;
        }),
      ]);
      show({
        state: "found",
        address,
        live,
        found: found.map((one, i) => ({ ...one, account: accounts[i] })),
      });
    } catch {
      show({ state: "failed", address, found });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    lookUp(text);
  };
  const problem = result?.state === "problem" ? result.text : undefined;

  return (
    <section className="lookup" aria-label="Look up an address">
      <form onSubmit={submit}>
        <label htmlFor="address">Stellar address</label>
        <p id="hint" className="hint">
          No wallet needed. This only reads public data.
        </p>
        <div className="field">
          <input
            id="address"
            className="mono"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="hint problem"
            aria-invalid={Boolean(problem)}
          />
          <button type="submit">Look up</button>
        </div>
      </form>
      <div className="samples">
        <p id="samples">Or pick someone from the testnet table:</p>
        <ul aria-labelledby="samples">
          {table.assets[0]?.rows.map((row, i) => (
            <li key={row.claimant}>
              <button type="button" className="sample" onClick={() => lookUp(row.claimant)}>
                {PEOPLE[i]} <span className="mono">{short(row.claimant)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div aria-live="polite">
        <p id="problem" className={problem && "problem"}>
          {problem}
        </p>
        {result?.state === "loading" && <p>Reading testnet.</p>}
        {(result?.state === "found" || result?.state === "failed") && <Answer result={result} />}
      </div>
    </section>
  );
}

const now = ({ pool, index }: Found, live: Live) => {
  const { counted, paid } = live.pools[pool] as LivePool;
  return { counted, paid: paid[index] ?? 0n };
};

function Answer({ result }: { result: Extract<Result, { found: Found[] }> }) {
  return (
    <div className="answer">
      <h2>
        <span className="mono whole">{result.address}</span>
      </h2>
      {result.found.map((found) => (
        <Entry
          key={`${found.pool} ${found.index}`}
          {...found}
          network={table.network}
          now={result.state === "found" ? now(found, result.live) : undefined}
        >
          <a href="/try/">Practise claiming on testnet</a>
        </Entry>
      ))}
    </div>
  );
}

function Now() {
  const [reading, retry] = useLive();
  return (
    <section>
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

mount(
  "/",
  <>
    <div className="opening">
      <h1>Second Round repays exploit victims on Stellar as the stolen money comes back.</h1>
      <p>Look up an address to see what it is owed, what it was paid, and what stops the rest.</p>
    </div>
    <LookUp />
    <Now />
    <section>
      <h2>How a repayment works</h2>
      <dl className="terms">
        <div>
          <dt>One table, published once</dt>
          <dd>
            The person leading the recovery lists who is owed what and what they already received.
            You are trusting them to get that list right. The contract cannot know if a row is
            missing or wrong, so <a href="/check/">anyone can check it against the records</a>.
          </dd>
        </div>
        <div>
          <dt>Time to read it</dt>
          <dd>
            A notice period runs before the contract takes deposits. It is not a vote. Only the lead
            can change the table, and each change starts the period again. After it ends, nobody can
            change it.
          </dd>
        </div>
        <div>
          <dt>Each deposit is shared by one rule</dt>
          <dd>
            People an earlier round skipped are brought level first. Then everyone gets the same
            share of what they are still owed. Anyone can send the payments, and nobody has to ask.
          </dd>
        </div>
        <div>
          <dt>No account needed yet</dt>
          <dd>
            Someone with no Stellar account signs once. That opens the account and collects the
            money. <a href="/try/">Try it with a throwaway key</a>, or{" "}
            <a href="/claim/">claim from a real table</a>.
          </dd>
        </div>
      </dl>
    </section>
  </>,
);

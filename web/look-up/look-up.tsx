import { type FormEvent, useRef, useState } from "react";
import type { Account } from "../../src/lib/receive";
import { wrong } from "../address";
import tablet from "../art/tablet.webp";
import { type Live, type LivePool, readAccount, readLive } from "../chain";
import { Entry } from "../entry";
import { type Debts, PEOPLE, short, TESTNET } from "../tables";
import { Intro, mount } from "../ui";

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
    <section className="lookup glass" aria-label="Look up an address">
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

mount(
  "/look-up/",
  <>
    <Intro title="Look up what an address is owed" art={tablet}>
      <p>What it is owed, what it was paid, and what stops the rest.</p>
    </Intro>
    <LookUp />
  </>,
);

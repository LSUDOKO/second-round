import { type ReactNode, useEffect, useState } from "react";
import testnetUrl from "../../deployments/testnet-table.json?url";
import { toUnits } from "../../src/lib/amount";
import { contractLink, txLink } from "../../src/lib/endpoints";
import { due } from "../../src/lib/rule";
import columns from "../art/columns.webp";
import type { LivePool } from "../chain";
import {
  column,
  type Debts,
  fromJson,
  money,
  PEOPLE,
  type Published,
  percent,
  sha256,
  TESTNET,
} from "../tables";
import { Address, Bar, Intro, Key, mount, ReadingStatus, useLive } from "../ui";

/** The real incident's table. The site works without the file, and only sends it when asked. */
const [COMET] = Object.values(
  import.meta.glob<string>("../../data/comet/table.json", {
    query: "?url",
    import: "default",
    eager: true,
  }),
);
const REPO = "https://github.com/LSUDOKO/second-round/blob/main";
const FIRST_ROWS = 10;

/** Money typed by a visitor, or undefined while it is not an amount. */
function parse(text: string): bigint | undefined {
  try {
    return toUnits(text.replaceAll(",", "") || "0");
  } catch {
    return undefined;
  }
}

function Asset({ table, debts, pool }: { table: Published; debts: Debts; pool?: LivePool }) {
  const live = table.network === "testnet";
  const counted = pool?.counted ?? 0n;
  const left = debts.owed - counted;
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);

  const typed = parse(text);
  const extra = typed === undefined ? 0n : typed > left ? left : typed;
  const owed = debts.rows.reduce((sum, row) => sum + row.owed, 0n);
  const before = owed - debts.owed;
  const wanted = query.trim().toUpperCase();
  const matches = debts.rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.claimant.includes(wanted) || row.payTo.includes(wanted));
  const shown = all ? matches : matches.slice(0, FIRST_ROWS);
  const id = (part: string) => `${debts.code}-${part}`;

  return (
    <section>
      <h2>{debts.code}</h2>
      <p>
        {debts.rows.length} people are owed {money(owed)} {debts.code} in all. They were paid{" "}
        {money(before)} before{live ? "" : `, and ${money(left)} is still owed`}.
        {pool &&
          ` This contract has paid ${money(pool.delivered)}, and ${money(left)} has not come back yet.`}
      </p>
      <Bar owed={owed} prior={before} paid={pool?.delivered} more={extra} level={debts.level} />

      <div className="whatif glass">
        <label htmlFor={id("more")}>What if this much more {debts.code} comes back?</label>
        <div className="field">
          <input
            id={id("more")}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-describedby={id("answer")}
            aria-invalid={typed === undefined}
          />
          <button type="button" className="second" onClick={() => setText(money(left / 2n))}>
            Half of the rest
          </button>
          <button type="button" className="second" onClick={() => setText(money(left))}>
            All of it
          </button>
        </div>
        <p id={id("answer")} role="status">
          {typed === undefined
            ? "Type an amount with up to seven decimals."
            : typed > left
              ? `Only ${money(left)} ${debts.code} is still owed, so the table shows that. Anything above it goes back to the return address.`
              : "The table shows what each person would get. Nothing is sent."}
        </p>
      </div>

      {debts.rows.length > FIRST_ROWS && (
        <div className="filter">
          <label htmlFor={id("find")}>Find an address in the {debts.code} table</label>
          <input
            id={id("find")}
            className="mono"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <p role="status">
            {wanted ? `${matches.length} of ${debts.rows.length} rows match.` : ""}
          </p>
        </div>
      )}

      <Key show={live ? ["before", "here", "due", "more", "level"] : ["before", "more", "level"]} />
      <table>
        <caption className="hidden">
          Who is owed {debts.code}, what they were paid, and what they would get
        </caption>
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col" className="wide">
              Progress
            </th>
            <th scope="col">Owed</th>
            <th scope="col">Paid before</th>
            {live && <th scope="col">Paid here</th>}
            <th scope="col">{live ? "Due now" : "Still owed"}</th>
            <th scope="col">Would get</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ row, index }) => {
            const paid = pool?.paid[index];
            const now = due(debts, row, counted);
            const more = due(debts, row, counted + extra) - now;
            const waiting = paid === undefined ? undefined : now - paid;
            return (
              <tr key={index}>
                <th scope="row">
                  {live && <span className="who">{PEOPLE[index]}</span>}
                  <Address id={row.claimant} network={table.network} />
                  {row.payTo !== row.claimant && (
                    <small>
                      paid to <Address id={row.payTo} network={table.network} />
                    </small>
                  )}
                </th>
                <td className="wide">
                  <Bar {...row} paid={paid} due={waiting} more={more} level={debts.level} />
                </td>
                <td data-label="Owed">{column(row.owed)}</td>
                <td data-label="Paid before">{column(row.prior)}</td>
                {live && (
                  <td data-label="Paid here">{paid === undefined ? "Not known" : column(paid)}</td>
                )}
                <td data-label={live ? "Due now" : "Still owed"}>
                  {!live
                    ? column(row.owed - row.prior)
                    : waiting === undefined
                      ? "Not known"
                      : column(waiting)}
                </td>
                <td data-label="Would get">{column(more)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {matches.length > shown.length && (
        <button type="button" className="second" onClick={() => setAll(true)}>
          Show all {matches.length} rows
        </button>
      )}
      <p className="hint">Amounts are rounded down to two decimals.</p>
    </section>
  );
}

function Rule({ table, children }: { table: Published; children?: ReactNode }) {
  const reached = table.assets.map(({ code, level }) => `${percent(level)} of each ${code} debt`);
  return (
    <section>
      <h2>The payout rule</h2>
      <p>
        An earlier round reached {reached.join(" and ")}. That is the dashed line. New money first
        goes to anyone below the line, until they reach it too. After that, everyone gets the same
        share of what they are still owed. Fractions are rounded down.
      </p>
      {children}
    </section>
  );
}

function Hash({ text, expected }: { text: string; expected?: string }) {
  const [hash, setHash] = useState<string>();
  useEffect(() => {
    sha256(text).then(setHash);
  }, [text]);
  if (!hash) return "Working it out";
  return (
    <>
      <span className="mono whole">{hash}</span>
      {expected && (
        <strong className={expected === hash ? "good" : "problem"}>
          {expected === hash
            ? "Matches the hash stored in the contract"
            : "Does not match the hash stored in the contract"}
        </strong>
      )}
    </>
  );
}

function Testnet() {
  const [reading, retry] = useLive();
  const live = reading.state === "ready" ? reading.live : undefined;
  const { table, contract, transactions } = TESTNET;
  const locked = live && live.locksAt * 1000n <= BigInt(Date.now());
  return (
    <>
      <Intro title="The testnet repayment" art={columns}>
        <p>
          A finished run of the demo, with four throwaway accounts and MOCK, which is pretend money.
          The table below is the file the contract was created with.
        </p>
      </Intro>
      <ReadingStatus reading={reading} retry={retry} />
      {table.assets.map((debts, i) => (
        <Asset key={debts.asset} table={table} debts={debts} pool={live?.pools[i]} />
      ))}
      <Rule table={table} />
      <section>
        <h2>Check it yourself</h2>
        <dl className="facts">
          <dt>Contract</dt>
          <dd>
            <a className="mono whole" href={contractLink(contract)}>
              {contract}
            </a>
          </dd>
          <dt>State</dt>
          <dd>
            {!live
              ? "Not known"
              : live.cancelled
                ? "Cancelled"
                : locked
                  ? "Locked. The table can no longer change, and the lead has no power left."
                  : "In its notice period. The lead can still change the table."}
          </dd>
          <dt>Table hash (SHA-256)</dt>
          <dd>
            <Hash text={table.text} expected={live?.fileHash} />
          </dd>
          <dt>Table file</dt>
          <dd>
            <a href={testnetUrl} download="testnet-table.json">
              Download the table
            </a>
          </dd>
        </dl>
        <h3>Transactions</h3>
        <ol className="plainlist">
          {transactions.map(({ step, hash }) => (
            <li key={hash}>
              <a href={txLink(hash)}>{step}</a>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Comet({ url }: { url: string }) {
  const [table, setTable] = useState<Published | "failed">();
  useEffect(() => {
    fetch(url)
      .then((response) => response.text())
      .then(fromJson)
      .then(setTable, () => setTable("failed"));
  }, [url]);

  return (
    <>
      <Intro title="Comet, worked out as a second round" art={columns}>
        <p>
          What our rule would do for the real people hurt in the exploit of 25 August 2026, if more
          money came back.
        </p>
      </Intro>
      <p className="notice">
        <strong>This is a calculation on public data, not a repayment.</strong> Nobody can claim
        anything here. No money has moved, no contract exists for it, and we have no connection to
        the teams involved.
      </p>
      <p>
        On 25 August 2026 an attacker drained the BLND/USDC pool that Blend uses on Stellar. On 23
        October the team paid people back in part, from the funds it had by then. This is what our
        rule would do with money that came back later.
      </p>
      <p>
        <strong>
          113 of those payments could not be sent straight to the person, so each was left as a
          claimable balance. Two months later, 106 were still not collected.
        </strong>{" "}
        The payer can take an uncollected balance back 182 days after it was made. We counted them
        in <a href={`${REPO}/data/comet/payments.json`}>the payments read from the ledger</a> on 23
        December 2026 (UTC). <a href="/unclaimed/">See the ones still waiting now</a>.
      </p>
      {!table && <p role="status">Loading the table.</p>}
      {table === "failed" && (
        <p role="alert" className="problem">
          The table did not load. Reload the page to try again.
        </p>
      )}
      {table && table !== "failed" && (
        <>
          {table.assets.map((debts) => (
            <Asset key={debts.asset} table={table} debts={debts} />
          ))}
          <Rule table={table}>
            <p>
              Here the first step moves very little. The only people that round missed were due less
              than 0.01 each.
            </p>
          </Rule>
          <section>
            <h2>Where the numbers come from</h2>
            <dl className="facts">
              <dt>Sources</dt>
              {table.sources.map((source) => (
                <dd key={source}>
                  {source.startsWith("https://") ? (
                    <a className="whole" href={source}>
                      {source}
                    </a>
                  ) : (
                    source
                  )}
                </dd>
              ))}
              <dt>Left out</dt>
              <dd>
                {table.excluded.length} entries that the source itself leaves out. Each is in the
                table file with its reason.
              </dd>
              <dt>Unclaimed payments</dt>
              <dd>
                A claimable balance from 23 October counts as paid, even if nobody has collected it
                yet.
              </dd>
              <dt>Table hash (SHA-256)</dt>
              <dd>
                <Hash text={table.text} />
              </dd>
              <dt>Files</dt>
              <dd>
                <a href={url} download="comet-table.json">
                  Download the table
                </a>{" "}
                or <a href={`${REPO}/data/comet/README.md`}>read how it was made</a>
              </dd>
            </dl>
          </section>
        </>
      )}
    </>
  );
}

const comet = COMET && new URLSearchParams(location.search).get("table") === "comet";

mount(
  "/repayment/",
  <>
    {COMET && (
      <nav className="tabs glass" aria-label="Tables">
        <a href="/repayment/" aria-current={comet ? undefined : "page"}>
          Testnet repayment
        </a>
        <a href="/repayment/?table=comet" aria-current={comet ? "page" : undefined}>
          Comet calculation
        </a>
      </nav>
    )}
    {comet && COMET ? <Comet url={COMET} /> : <Testnet />}
  </>,
);

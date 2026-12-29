import { useRef, useState } from "react";
import { TableError } from "../../src/lib/amount";
import lens from "../art/lens.webp";
import { Save } from "../save";
import { money } from "../tables";
import { Intro, mount } from "../ui";
import { Build } from "./build";
import type { Report } from "./checker";
import { Compare } from "./compare";
import { Objections } from "./object";
import { Safe } from "./safe";

type Files = { table?: File; source?: File };
type Result =
  | { state: "working" }
  | { state: "unreadable"; text: string }
  | { state: "done"; report: Report; names: string; table: string };

/** The Stellar SDK checks the addresses, so it is only sent when someone checks a table. */
const load = () => import("./checker");

function Check() {
  const [files, setFiles] = useState<Files>({});
  const [result, setResult] = useState<Result>();
  const latest = useRef(0);

  const run = async (names: string, read: () => Promise<{ table: string; source: string }>) => {
    const mine = ++latest.current;
    const show = (next: Result) => mine === latest.current && setResult(next);
    show({ state: "working" });
    try {
      const { table, source } = await read();
      const { check } = await load();
      show({ state: "done", names, table, report: check(table, source) });
    } catch (error) {
      show({
        state: "unreadable",
        text:
          error instanceof TableError
            ? error.message
            : "The check could not run. Reload the page and try again.",
      });
      if (!(error instanceof TableError)) console.error(error);
    }
  };
  const choose = (part: keyof Files, file: File | undefined) => {
    const next = { ...files, [part]: file };
    setFiles(next);
    const { table, source } = next;
    if (!table || !source) {
      latest.current++;
      setResult(undefined);
      return;
    }
    run(`${table.name} against ${source.name}`, async () => ({
      table: await table.text(),
      source: await source.text(),
    }));
  };
  const example = (mistakes: boolean) =>
    run(mistakes ? "The example with mistakes" : "The correct example", async () =>
      (await load()).example(mistakes),
    );

  return (
    <>
      <div className="drops glass">
        <div className="drop">
          <label htmlFor="table">The published table (.json)</label>
          <p id="table-hint" className="hint">
            Choose the file or drop it on the button.
          </p>
          <input
            id="table"
            type="file"
            accept=".json,application/json"
            aria-describedby="table-hint"
            onChange={(event) => choose("table", event.target.files?.[0])}
          />
        </div>
        <div className="drop">
          <label htmlFor="source">The records behind it (.csv)</label>
          <p id="source-hint" className="hint">
            The first line must be <code>asset,claimant,pay_to,owed,paid</code>
          </p>
          <input
            id="source"
            type="file"
            accept=".csv,text/csv"
            aria-describedby="source-hint"
            onChange={(event) => choose("source", event.target.files?.[0])}
          />
        </div>
      </div>
      <p>The files stay on your computer. The check starts when both are chosen.</p>
      <p className="buttons">
        <button type="button" className="second" onClick={() => example(false)}>
          Check a correct example
        </button>
        <button type="button" className="second" onClick={() => example(true)}>
          Check an example with mistakes
        </button>
        <button
          type="button"
          className="second"
          onClick={() => run("The real Comet table", async () => (await load()).comet())}
        >
          Check the real Comet table
        </button>
      </p>
      <div aria-live="polite" className="answer">
        {result?.state === "working" && <p>Checking.</p>}
        {result?.state === "unreadable" && <p className="problem">{result.text}</p>}
        {result?.state === "done" && (
          <>
            <Outcome {...result} />
            <Safe key={result.report.hash} table={result.table} />
          </>
        )}
      </div>
    </>
  );
}

function Outcome({
  report: { problems, leftOut, assets, hash, projection },
  names,
}: Extract<Result, { state: "done" }>) {
  return (
    <>
      <h2>
        {problems.length === 0
          ? "The table matches its records"
          : `${problems.length} ${problems.length === 1 ? "problem" : "problems"} found`}
      </h2>
      <p>{names}</p>
      {problems.length > 0 && (
        <ul className="problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {leftOut.length > 0 && (
        <details open={leftOut.length <= 5}>
          <summary>
            {leftOut.length} left out on purpose. Read the reasons, because only a person can judge
            them
          </summary>
          <ul className="problems">
            {leftOut.map(({ code, claimant, unpaid, reason }) => (
              <li key={`${code} ${claimant}`}>
                <span className="mono whole">{claimant}</span>: {code},{" "}
                {unpaid === undefined ? "not in the records" : `${money(unpaid)} unpaid`}. {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {projection && (
        <section>
          <h3>What if the money comes back in three deposits?</h3>
          <p>
            First a quarter, then another quarter, then the rest. Two calculations agree on every
            row. This assumes everyone can receive payment. No money moves.
          </p>
          {projection.assets.map(({ asset, rows, destinations, outstanding, rounds }) => (
            <details key={asset}>
              <summary>
                {asset.split(":")[0]} · {outstanding} outstanding across {rows} rows
              </summary>
              <p className="mono whole">{asset}</p>
              <p>
                {destinations} distinct destinations. Each payout includes any earlier rounding
                balance it can use.
              </p>
              <table className="big">
                <caption>Amounts for each new deposit</caption>
                <thead>
                  <tr>
                    <th scope="col">Funded</th>
                    <th scope="col">Deposit</th>
                    <th scope="col">Payout</th>
                    <th scope="col">Still owed</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((r) => (
                    <tr key={r.percent}>
                      <th scope="row">{r.percent}%</th>
                      <td data-label="Deposit">{r.deposit}</td>
                      <td data-label="Payout">{r.payout}</td>
                      <td data-label="Still owed">{r.remainingDebt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
          <p>
            <Save
              name="rehearsal.json"
              type="application/json"
              text={`${JSON.stringify(projection, null, 2)}\n`}
              label="Download the rehearsal report"
            />
          </p>
          <p className="hint">
            The report includes totals, asset IDs and file hashes. Review exclusions separately
            before approving a table.
          </p>
        </section>
      )}
      <dl className="facts">
        <dt>Table hash (SHA-256)</dt>
        <dd className="mono whole">{hash}</dd>
        {assets.map(({ code, people, root, asset }) => (
          <div key={asset}>
            <dt>
              {code}: {people} {people === 1 ? "person" : "people"}, table root
            </dt>
            <dd className="mono whole">{root}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const TABS = [
  ["check", "Check a table"],
  ["build", "Build a table"],
  ["object", "Object to a table"],
] as const;
const chosen = new URLSearchParams(location.search).get("do") ?? "check";

mount(
  "/check/",
  <>
    <nav className="tabs glass" aria-label="Tables">
      {TABS.map(([id, label]) => (
        <a key={id} href={`/check/?do=${id}`} aria-current={chosen === id ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
    {chosen === "object" && (
      <>
        <Intro title="Object before the table locks" art={lens}>
          <p>
            If you are missing or your amount is wrong, say it while the table can still change.
            Nobody can delete what you say, not even the recovery team.
          </p>
        </Intro>
        <Objections />
      </>
    )}
    {chosen === "build" && (
      <>
        <Intro title="Build a table for any incident" art={lens}>
          <p>
            Bring the list of who is owed what. If some of it was paid already, name the accounts
            that paid. The ledger fills in the rest.
          </p>
        </Intro>
        <Build />
      </>
    )}
    {chosen === "check" && (
      <>
        <Intro title="Check a table before you trust it" art={lens}>
          <p>
            The contract can prove that a row belongs to the published table. It cannot know whether
            the table is right. This compares a table with the records it was made from, and lists
            what does not match.
          </p>
        </Intro>
        <Check />
        <Compare />
        <section>
          <h2>What it looks for</h2>
          <ul>
            <li>Someone who is owed money but is missing, with no reason given</li>
            <li>Someone listed twice, or listed but not in the records</li>
            <li>A wrong amount owed or already paid, or a wrong catch-up</li>
            <li>A share for the earlier round that the records do not support</li>
            <li>A payment address that differs from the records</li>
            <li>A payment to the token's issuer, which would destroy the tokens</li>
          </ul>
          <p>
            It cannot tell whether the records themselves are honest. For that, compare them with
            another source, such as the ledger.
          </p>
        </section>
      </>
    )}
  </>,
);

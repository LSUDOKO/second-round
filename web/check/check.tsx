import { useRef, useState } from "react";
import { TableError } from "../../src/lib/amount";
import lens from "../art/lens.webp";
import { money } from "../tables";
import { Intro, mount } from "../ui";
import type { Report } from "./checker";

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
    if (!table || !source) return;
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
  report: { problems, leftOut, assets, hash },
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
      <dl className="facts">
        <dt>Table hash (SHA-256)</dt>
        <dd className="mono whole">{hash}</dd>
        {assets.map(({ code, people, root }) => (
          <div key={code}>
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

type Reading =
  | { state: "idle" }
  | { state: "reading" }
  | { state: "failed"; text: string }
  | { state: "ready"; safety: Awaited<ReturnType<Awaited<ReturnType<typeof load>>["safety"]>> };

/** Whether the payments would arrive, which only the network can say. */
function Safe({ table }: { table: string }) {
  const [reading, setReading] = useState<Reading>({ state: "idle" });
  const read = async () => {
    setReading({ state: "reading" });
    const tools = await load();
    setReading(
      await tools.safety(table).then(
        (safety): Reading => ({ state: "ready", safety }),
        (error): Reading => ({ state: "failed", text: tools.describe(error) }),
      ),
    );
  };
  return (
    <section>
      <h2>Would the payments arrive?</h2>
      <p>
        The table can be right and a payment can still be refused, because an account is missing,
        frozen or has no trustline. This asks the network about every address in the table, before
        the table is locked for good.
      </p>
      {reading.state === "ready" ? (
        <Arrivals {...reading.safety} />
      ) : (
        <p>
          <button type="button" aria-disabled={reading.state === "reading"} onClick={read}>
            {reading.state === "reading" ? "Reading the accounts" : "Read the accounts"}
          </button>
        </p>
      )}
      {reading.state === "failed" && <p className="problem">{reading.text}</p>}
    </section>
  );
}

function Arrivals({
  payments,
  blocked,
  help,
  warnings,
}: Extract<Reading, { state: "ready" }>["safety"]) {
  return (
    <>
      <dl className="figures">
        <div>
          <dt>Would arrive now</dt>
          <dd>
            {payments - blocked.length} of {payments}
          </dd>
        </div>
        <div>
          <dt>Accounts to open</dt>
          <dd>{help.accounts}</dd>
        </div>
        <div>
          <dt>Trustlines to open</dt>
          <dd>{help.trustlines}</dd>
        </div>
        <div>
          <dt>XLM budget needed, at most</dt>
          <dd>{money(help.xlm)}</dd>
        </div>
      </dl>
      {warnings.length > 0 && (
        <ul className="problems">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      <p className="hint">
        An account with spare XLM opens its own trustline, so the budget can turn out lower. This
        was true when it was read, and accounts change.
      </p>
    </>
  );
}

mount(
  "/check/",
  <>
    <Intro title="Check a table before you trust it" art={lens}>
      <p>
        The contract can prove that a row belongs to the published table. It cannot know whether the
        table is right. This compares a table with the records it was made from, and lists what does
        not match.
      </p>
    </Intro>
    <Check />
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
  </>,
);

import { type FormEvent, useEffect, useState } from "react";
import { money } from "../tables";
import type { Made } from "./checker";
import { Safe } from "./safe";

const load = () => import("./checker");

type Result =
  | { state: "idle" }
  | { state: "working"; text: string }
  | { state: "problem"; text: string }
  | { state: "done"; made: Made };

const BLANK = { name: "", network: "public", source: "", payers: "", from: "", to: "", owed: "" };

/** Makes a table from a list of debts and the accounts that already paid some of them. */
export function Build() {
  const [form, setForm] = useState(BLANK);
  const [result, setResult] = useState<Result>({ state: "idle" });
  const working = result.state === "working";
  const set = (key: keyof typeof BLANK) => (event: { target: { value: string } }) =>
    setForm({ ...form, [key]: event.target.value });

  const attempt = async (
    text: string,
    work: (tools: Awaited<ReturnType<typeof load>>) => Promise<Result>,
  ) => {
    if (working) return;
    setResult({ state: "working", text });
    const tools = await load().catch(() => undefined);
    setResult(
      tools
        ? await work(tools).catch(
            (error): Result => ({ state: "problem", text: tools.describe(error) }),
          )
        : { state: "problem", text: "The page could not load the rest of itself. Reload it." },
    );
  };
  const build = (event: FormEvent) => {
    event.preventDefault();
    attempt("Reading what these accounts paid. This can take half a minute.", async (tools) => ({
      state: "done",
      made: await tools.build(form),
    }));
  };
  const comet = () =>
    attempt("Loading the Comet list.", async (tools) => {
      setForm(await tools.cometForm());
      return { state: "idle" };
    });

  return (
    <>
      <form className="claim glass" onSubmit={build}>
        <p>
          <button type="button" className="second" aria-disabled={working} onClick={comet}>
            Fill in the Comet incident
          </button>
        </p>
        <label htmlFor="incident">Name of the incident</label>
        <input id="incident" value={form.name} onChange={set("name")} autoComplete="off" required />
        <label htmlFor="network">Network</label>
        <select id="network" value={form.network} onChange={set("network")}>
          <option value="public">Main network</option>
          <option value="testnet">Testnet</option>
        </select>
        <label htmlFor="origin">Where the list of debts comes from</label>
        <input
          id="origin"
          value={form.source}
          onChange={set("source")}
          autoComplete="off"
          placeholder="A link that anyone can open"
          required
        />
        <label htmlFor="owed">Who is owed what</label>
        <p id="owed-hint" className="hint">
          Choose a file or paste it. The first line must be <code>asset,claimant,pay_to,owed</code>.
          Leave <code>pay_to</code> empty to pay the person directly.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="A file with who is owed what"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (file) setForm({ ...form, owed: await file.text() });
          }}
        />
        <textarea
          id="owed"
          className="mono"
          rows={6}
          value={form.owed}
          onChange={set("owed")}
          spellCheck={false}
          aria-describedby="owed-hint"
          required
        />
        <label htmlFor="payers">Accounts that already paid some of it</label>
        <p id="payers-hint" className="hint">
          One per line. Leave it empty if nobody was paid yet. The ledger says who got what, so
          nobody has to type it.
        </p>
        <textarea
          id="payers"
          className="mono"
          rows={2}
          value={form.payers}
          onChange={set("payers")}
          spellCheck={false}
          aria-describedby="payers-hint"
        />
        {form.payers.trim() && (
          <div className="days">
            <p>
              <label htmlFor="from">First day of those payments (UTC)</label>
              <input id="from" type="date" value={form.from} onChange={set("from")} required />
            </p>
            <p>
              <label htmlFor="to">Last day (UTC)</label>
              <input id="to" type="date" value={form.to} onChange={set("to")} required />
            </p>
          </div>
        )}
        <button type="submit" aria-disabled={working}>
          Build the table
        </button>
      </form>
      <p>Your list stays on this computer. Only the paying accounts are looked up.</p>
      <div aria-live="polite" className="answer">
        {result.state === "working" && <p>{result.text}</p>}
        {result.state === "problem" && <p className="problem">{result.text}</p>}
        {result.state === "done" && <Ready key={result.made.hash} {...result.made} />}
      </div>
    </>
  );
}

function Ready({ table, records, hash, assets, notes, matchesComet }: Made) {
  return (
    <>
      <h2>The table is ready</h2>
      {matchesComet && (
        <p className="good">
          Every row is the same as in the Comet table we published. It took the list of debts and
          the ledger, and nothing else.
        </p>
      )}
      <table className="big">
        <caption className="hidden">What the table holds</caption>
        <thead>
          <tr>
            <th scope="col">Asset</th>
            <th scope="col">People still owed</th>
            <th scope="col">Still owed</th>
            <th scope="col">Already paid</th>
            <th scope="col">Share they reached</th>
          </tr>
        </thead>
        <tbody>
          {assets.map(({ code, people, owed, paid, share }) => (
            <tr key={code}>
              <th scope="row">{code}</th>
              <td data-label="People still owed">{people}</td>
              <td data-label="Still owed">{money(owed)}</td>
              <td data-label="Already paid">{money(paid)}</td>
              <td data-label="Share they reached">{share}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {notes.length > 0 && (
        <>
          <h3>Look at these first</h3>
          <ul className="problems">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </>
      )}
      <p className="buttons">
        <Save name="table.json" type="application/json" text={table} label="Download the table" />
        <Save name="debts.csv" type="text/csv" text={records} label="Download the records" />
      </p>
      <dl className="facts">
        <dt>Table hash (SHA-256)</dt>
        <dd className="mono whole">{hash}</dd>
        <dt>Next</dt>
        <dd>
          Publish both files, so that people can check them. On testnet,{" "}
          <code>bun run repay create table.json</code> makes the repayment.
        </dd>
      </dl>
      <Safe table={table} />
    </>
  );
}

function Save({ name, type, text, label }: Record<"name" | "type" | "text" | "label", string>) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([text], { type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [text, type]);
  return (
    <a className="button second" href={url} download={name}>
      {label}
    </a>
  );
}

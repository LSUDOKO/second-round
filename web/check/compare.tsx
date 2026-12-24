import { useState } from "react";
import { Address } from "../ui";
import type { Difference } from "./checker";

const load = () => import("./checker");
const SHOWN = 50;

type Files = { before?: File; after?: File };
type Result = { problem: string } | { changes: Difference[] };

/** What the lead changed between two versions of a table. */
export function Compare() {
  const [files, setFiles] = useState<Files>({});
  const [result, setResult] = useState<Result>();

  const run = async (read: () => Promise<[string, string]>) => {
    const tools = await load().catch(() => undefined);
    if (!tools) return setResult({ problem: "The page could not load the rest of itself." });
    try {
      setResult({ changes: tools.differences(...(await read())) });
    } catch (error) {
      setResult({ problem: tools.describe(error) });
    }
  };
  const choose = (part: keyof Files, file: File | undefined) => {
    const next = { ...files, [part]: file };
    setFiles(next);
    const { before, after } = next;
    if (before && after) run(async () => [await before.text(), await after.text()]);
  };

  return (
    <section>
      <h2>Did the table change?</h2>
      <p>
        Until it locks, the lead can replace a table. Compare the version you saved with the new one
        to see whose line is different.
      </p>
      <div className="drops glass">
        {(["before", "after"] as const).map((part) => (
          <div className="drop" key={part}>
            <label htmlFor={part}>
              {part === "before" ? "The older table" : "The newer table"}
            </label>
            <input
              id={part}
              type="file"
              accept=".json,application/json"
              onChange={(event) => choose(part, event.target.files?.[0])}
            />
          </div>
        ))}
      </div>
      <p>
        <button
          type="button"
          className="second"
          onClick={() => run(async () => (await load()).versions())}
        >
          Compare an example
        </button>
      </p>
      <div aria-live="polite" className="answer">
        {result && "problem" in result && <p className="problem">{result.problem}</p>}
        {result && "changes" in result && (
          <>
            <h3>
              {result.changes.length === 0
                ? "No person's line changed"
                : `${result.changes.length} ${result.changes.length === 1 ? "line" : "lines"} changed`}
            </h3>
            <ul className="problems">
              {result.changes.slice(0, SHOWN).map(({ code, claimant, text }) => (
                <li key={`${code} ${claimant}`}>
                  {code}: <Address id={claimant} network="testnet" /> {text}
                </li>
              ))}
            </ul>
            {result.changes.length > SHOWN && (
              <p>
                These are the first {SHOWN}. <code>bun run compare-tables</code> lists them all.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

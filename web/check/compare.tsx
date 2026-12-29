import { useRef, useState } from "react";
import { TableError } from "../../src/lib/amount";
import type { Impact } from "../../src/lib/impact";
import { ImpactView } from "../impact";

const load = () => import("./checker");

type Files = { before?: File; after?: File };
type Result = { problem: string } | { report: Impact };

/** What the lead changed between two versions of a table. */
export function Compare() {
  const [example, setExample] = useState(false);
  const [files, setFiles] = useState<Files>({});
  const [result, setResult] = useState<Result>();

  const latest = useRef(0);
  const run = async (read: () => Promise<[string, string]>) => {
    const current = ++latest.current;
    setResult(undefined);
    try {
      const tools = await load();
      const files = await read();
      if (current === latest.current) setResult({ report: tools.impact(...files) });
    } catch (error) {
      if (current === latest.current)
        setResult({
          problem:
            error instanceof TableError
              ? error.message
              : "Could not compare these files. Check both table files and try again.",
        });
    }
  };
  const choose = (part: keyof Files, file: File | undefined) => {
    const next = { ...files, [part]: file };
    setExample(false);
    setFiles(next);
    latest.current++;
    setResult(undefined);
    const { before, after } = next;
    if (before && after) run(async () => [await before.text(), await after.text()]);
  };

  return (
    <section>
      <h2>Did the table change?</h2>
      <p>
        Until it locks, the lead can replace a table. Compare the version you saved with the new one
        to see which payments would change, including those for people whose own rows stayed the
        same.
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
          onClick={() => {
            setExample(true);
            run(async () => (await load()).versions());
          }}
        >
          Compare an example
        </button>
      </p>
      <div aria-live="polite" className="answer">
        {result && example && (
          <p>Showing the built-in MOCK example. Select both files to review your own tables.</p>
        )}
        {result && "problem" in result && <p className="problem">{result.problem}</p>}
        {result && "report" in result && (
          <ImpactView
            key={result.report.beforeHash + result.report.afterHash}
            report={result.report}
          />
        )}
      </div>
    </section>
  );
}

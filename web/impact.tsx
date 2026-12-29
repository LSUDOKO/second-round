import { useEffect, useRef, useState } from "react";
import type { Impact } from "../src/lib/impact";
import { matchesSummary, summary } from "../src/lib/summary";
import { Save } from "./save";
import { Address } from "./ui";

const SHOWN = 50;

/** No SDK on initial load. The caller passes the result of a local comparison. */
export function ImpactView({
  report,
  onCheck,
}: {
  report: Impact;
  onCheck?: (ready: boolean) => void;
}) {
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current++;
    },
    [],
  );
  const [status, setStatus] = useState("");
  const check = async (file?: File) => {
    const id = ++latest.current;
    onCheck?.(!file);
    setStatus(file ? "Checking the summary…" : "");
    if (!file) return;
    try {
      const text = await file.text();
      if (id !== latest.current) return;
      const matches = matchesSummary(report, text);
      setStatus(
        matches
          ? "Both file hashes and the projected results match."
          : "Summary mismatch. Check both versions and use the original export.",
      );
      onCheck?.(matches);
    } catch {
      if (id === latest.current) setStatus("Could not read the summary. Choose another file.");
    }
  };
  const [percent, setPercent] = useState(50);
  const [query, setQuery] = useState("");
  const matches = (claimant: string) => claimant.includes(query.trim().toUpperCase());
  const changed = report.changes.filter((row) => matches(row.claimant));
  const redirects = report.changes.filter((row) => row.redirected).length;
  return (
    <>
      <h3>
        {report.changes.length === 0
          ? "No person's line changed"
          : `${report.changes.length} ${report.changes.length === 1 ? "line" : "lines"} changed`}
      </h3>
      {report.beforeHash === report.afterHash && (
        <p>The files are identical. Replacing this table would only restart the notice period.</p>
      )}
      {report.exclusionsChanged && (
        <p className="problem">The exclusions or their reasons changed. Review both lists.</p>
      )}
      {report.sourcesChanged && <p className="problem">The source references changed.</p>}
      {report.nameChanged && <p>The table name changed.</p>}
      {redirects > 0 && (
        <p className="problem">
          Changed payout addresses: {redirects}. Confirm each change directly with the claimant,
          even when the amount stays the same.
        </p>
      )}
      <label htmlFor="impact-search">Filter rows by claimant address</label>
      <input
        id="impact-search"
        value={query}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
      />
      {changed.length > 0 && (
        <ul className="problems">
          {changed.slice(0, SHOWN).map((row) => (
            <li key={row.asset + row.claimant}>
              <span className="mono whole">{row.asset}</span>{" "}
              <Address id={row.claimant} network={report.network} />{" "}
              <span className="whole">{row.text}</span>
            </li>
          ))}
        </ul>
      )}
      <h3>Who would receive a different amount?</h3>
      <p>
        Both tables get the same deposit per asset. An unchanged row can receive a different share
        when other debts change. This assumes all payments succeed.
      </p>
      <label htmlFor="impact-size">Deposit as a share of the smaller outstanding total</label>
      <select
        id="impact-size"
        value={percent}
        onChange={(event) => setPercent(Number(event.target.value))}
      >
        {[25, 50, 100].map((n) => (
          <option key={n} value={n}>
            {n}%
          </option>
        ))}
      </select>
      {report.assets.map((asset) => {
        const scenario = asset.scenarios.find((s) => s.percent === percent);
        if (!scenario) return null;
        const rows = scenario.payouts.filter((row) => matches(row.claimant));
        return (
          <section key={asset.asset}>
            <h4 className="mono whole">{asset.asset}</h4>
            {asset.ratesChanged && (
              <p className="problem">The declared first-round share changed.</p>
            )}
            <p>
              Outstanding before: {asset.owedBefore}. After: {asset.owedAfter}. Deposit in each
              case: <strong>{scenario.deposit}</strong>.
            </p>
            <p>
              Different payouts: {scenario.payouts.length}. Of those, {scenario.indirect} had no
              change to their own row.
            </p>
            {rows.length > 0 ? (
              <table className="big">
                <caption>Projected payouts for matching claimants</caption>
                <thead>
                  <tr>
                    <th scope="col">Claimant</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                    <th scope="col">Row</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, SHOWN).map((row) => (
                    <tr key={row.claimant}>
                      <th scope="row">
                        <Address id={row.claimant} network={report.network} />
                      </th>
                      <td data-label="Before">{row.before}</td>
                      <td data-label="After">{row.after}</td>
                      <td data-label="Row">{row.unchangedRow ? "Unchanged" : "Edited"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>No matching payout amounts changed at this deposit.</p>
            )}
            <p className="hint">
              Rounding balance before: {scenario.roundingBefore}. After: {scenario.roundingAfter}.
            </p>
          </section>
        );
      })}
      <details>
        <summary>Compare the file hashes</summary>
        <dl className="facts">
          <dt>Before</dt>
          <dd className="mono whole">{report.beforeHash}</dd>
          <dt>After</dt>
          <dd className="mono whole">{report.afterHash}</dd>
        </dl>
      </details>
      <p>
        For reviewers who only need totals, the summary omits claimant rows. It still includes asset
        issuers, amounts and file hashes.
      </p>
      <p>
        <Save
          name="replacement-summary.json"
          type="application/json"
          text={`${JSON.stringify(summary(report), null, 2)}\n`}
          label="Download the summary without claimant rows"
        />
      </p>
      <label htmlFor="peer-summary">Compare a reviewer’s summary (optional)</label>
      <p className="hint" id="summary-help">
        Choose the original summary JSON. This checks agreement on both files and the calculations.
        Confirm who sent it separately.
      </p>
      <input
        id="peer-summary"
        type="file"
        accept=".json,application/json"
        aria-describedby="summary-help"
        onChange={(event) => check(event.target.files?.[0])}
      />
      <p role="status">{status}</p>
      <p className="hint">
        Totals cover all rows. Lists show up to {SHOWN} matches each. The full report contains
        addresses and amounts for all scenarios, including filtered-out rows. Keep it private.
      </p>
      <p>
        <Save
          name="replacement-review.json"
          type="application/json"
          text={`${JSON.stringify(report, null, 2)}\n`}
          label="Download the full comparison"
        />
      </p>
    </>
  );
}

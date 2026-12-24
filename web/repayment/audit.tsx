import { useEffect, useState } from "react";
import { fromUnits } from "../../src/lib/amount";
import type { Audit as Report } from "../../src/lib/audit";
import { txLink } from "../../src/lib/endpoints";
import { money } from "../tables";
import { Address } from "../ui";

const load = () => import("./tools");

type View =
  | { state: "idle" }
  | { state: "reading"; found: number }
  | { state: "failed"; text: string }
  | ({ state: "done" } & Report);

/** Compares what the contract says with what the ledger shows, when someone asks for it. */
export function Audit({ contract, table }: { contract: string; table: string }) {
  const [view, setView] = useState<View>({ state: "idle" });
  const run = async () => {
    if (view.state === "reading") return;
    setView({ state: "reading", found: 0 });
    const tools = await load();
    await tools
      .auditOf(contract, table, (found) => setView({ state: "reading", found }))
      .then(
        (report) => setView({ state: "done", ...report }),
        (error) => setView({ state: "failed", text: tools.describe(error) }),
      );
  };
  const wrong = view.state === "done" && view.findings.some(({ ok }) => !ok);
  return (
    <section>
      <h2>Audit it from public records</h2>
      <p>
        This reads the payments from the people's own histories on the ledger, not from the contract
        or from us. Then a calculator that shares no code with the contract works out every share
        again.
      </p>
      <button type="button" aria-disabled={view.state === "reading"} onClick={run}>
        {view.state === "done" ? "Audit again" : "Run the audit"}
      </button>
      <div aria-live="polite">
        {view.state === "reading" && (
          <p>Reading the ledger. {view.found} transfers found so far.</p>
        )}
        {view.state === "failed" && <p className="problem">{view.text}</p>}
        {view.state === "done" && (
          <p className={wrong ? "problem" : "good"}>
            {wrong ? "Something does not match." : "Everything matches."}
          </p>
        )}
      </div>
      {view.state === "done" && <Findings {...view} contract={contract} />}
    </section>
  );
}

function Findings({ findings, transfers, contract }: Report & { contract: string }) {
  const received = transfers.filter(({ to }) => to === contract);
  return (
    <>
      <dl className="facts">
        {findings.map(({ claim, ok, detail }) => (
          <div key={claim}>
            <dt>{claim}</dt>
            <dd>
              <strong className={ok ? "good" : "problem"}>{ok ? "Yes" : "No"}</strong> {detail}
            </dd>
          </div>
        ))}
      </dl>
      <h3>Money that came in</h3>
      <p>
        These are the transfers from the lead. Money from anyone else is part of the contract's
        total, but Horizon cannot list it.
      </p>
      <ul className="plainlist">
        {received.map(({ id, hash, amount, asset, from }) => (
          <li key={id}>
            <a href={txLink(hash)}>
              {money(amount)} {asset === "native" ? "XLM" : asset.split(":")[0]}
            </a>{" "}
            from <Address id={from} network="testnet" />
          </li>
        ))}
      </ul>
      <Download transfers={transfers} />
    </>
  );
}

function Download({ transfers }: Pick<Report, "transfers">) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const lines = transfers.map(({ at, asset, from, to, amount, hash }) =>
      [at, asset, from, to, fromUnits(amount), hash].join(),
    );
    const csv = ["time,asset,from,to,amount,transaction", ...lines, ""].join("\n");
    const made = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [transfers]);
  return (
    <p>
      <a href={url} download="transfers.csv">
        Download all {transfers.length} transfers as a spreadsheet
      </a>
    </p>
  );
}

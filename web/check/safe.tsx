import { useState } from "react";
import { money } from "../tables";

const load = () => import("./checker");

type Reading =
  | { state: "idle" }
  | { state: "reading" }
  | { state: "failed"; text: string }
  | { state: "ready"; safety: Awaited<ReturnType<Awaited<ReturnType<typeof load>>["safety"]>> };

/** Whether the payments would arrive, which only the network can say. */
export function Safe({ table }: { table: string }) {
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

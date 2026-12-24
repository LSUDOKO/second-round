import { useState } from "react";
import { txLink } from "../../src/lib/endpoints";
import type { Receipt } from "../../src/lib/returns";
import { money } from "../tables";
import { Address } from "../ui";

export const load = () =>
  import("./tools").catch(() => {
    throw new Error("The page could not load the rest of itself. Reload it and try again.");
  });

export type Shown = Receipt & { named: boolean };
type ArrivedProps = Shown & { contract: string; transaction: string };

export function Arrived(one: ArrivedProps) {
  const code = one.asset === "native" ? "XLM" : one.asset.split(":")[0];
  return (
    <>
      <h3>
        {money(one.amount)} {code} came back
      </h3>
      <dl className="facts">
        <dt>From</dt>
        <dd>
          <Address id={one.from} network="testnet" /> on {new Date(one.at).toLocaleString()}
        </dd>
        <dt>Mark</dt>
        <dd>
          {one.source === undefined ? "None" : `${one.source}`}
          {one.named && <strong className="good">This is the number for the name above</strong>}
        </dd>
        <dt>Transaction</dt>
        <dd>
          <a className="mono whole" href={txLink(one.transaction)}>
            {one.transaction}
          </a>
        </dd>
      </dl>
      {one.state === "budget" && (
        <p>
          This repayment does not owe XLM, so the money helps people in it to open accounts and
          trustlines.
        </p>
      )}
      {one.state === "arrived" && <p>The contract holds it, and has not counted it yet.</p>}
      {one.state === "old" && (
        <p>
          The network keeps the details of a count for a week, and this is older. The money is in{" "}
          <a href={`/repayment/?contract=${one.contract}`}>the repayment's total</a>.
        </p>
      )}
      {one.state === "counted" && <Shares {...one} code={code ?? ""} />}
    </>
  );
}

function Shares({ shares, code, contract, together }: ArrivedProps & { code: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? shares : shares.slice(0, 10);
  return (
    <>
      <p className="good">
        Counted. It raised the share of{" "}
        {shares.length === 1 ? "1 person" : `${shares.length} people`}.
      </p>
      {together && (
        <p className="hint">
          Other money was counted at the same moment. This shows what this part adds by itself.
        </p>
      )}
      <table>
        <caption className="hidden">Whose share this money raised</caption>
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col">{code}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ payTo, amount }) => (
            <tr key={payTo}>
              <th scope="row">
                <Address id={payTo} network="testnet" />
              </th>
              <td data-label={code}>{money(amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {shares.length > shown.length && (
        <button type="button" className="second" onClick={() => setAll(true)}>
          Show all {shares.length} people
        </button>
      )}
      <p>
        Our service sends it to them within a few minutes.{" "}
        <a href={`/repayment/?contract=${contract}`}>See the repayment, or send it now</a>.
      </p>
    </>
  );
}

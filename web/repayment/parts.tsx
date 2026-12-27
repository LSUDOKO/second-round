import { type ReactNode, useEffect, useState } from "react";
import { toUnits } from "../../src/lib/amount";
import { due } from "../../src/lib/rule";
import type { LivePool } from "../chain";
import { Save } from "../save";
import { column, type Debts, money, type Published, percent, sha256 } from "../tables";
import { Address, Bar, Key } from "../ui";
import { toSheet } from "./sheet";

const FIRST_ROWS = 10;

/** Money typed by a visitor, or undefined while it is not an amount. */
function parse(text: string): bigint | undefined {
  try {
    return toUnits(text.replaceAll(",", "") || "0");
  } catch {
    return undefined;
  }
}

type AssetProps = {
  table: Published;
  debts: Debts;
  pool?: LivePool;
  /** What to call each person, in table order. */
  names?: string[];
};

export function Asset({ table, debts, pool, names }: AssetProps) {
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

      <Key
        show={[
          "before",
          ...(live ? (["here", "due"] as const) : []),
          "more",
          ...(debts.level > 0 ? (["level"] as const) : []),
        ]}
      />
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
                  {names && <span className="who">{names[index]}</span>}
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
      <p className="hint">Amounts are rounded down to two decimals. The file has them exactly.</p>
      <p>
        <Save
          name={`${debts.code}-rows.csv`}
          type="text/csv"
          text={toSheet(debts, pool, extra)}
          label={`Download the ${debts.rows.length} rows as a spreadsheet`}
        />
      </p>
    </section>
  );
}

export function Rule({ table, children }: { table: Published; children?: ReactNode }) {
  const before = table.assets.filter(({ level }) => level > 0);
  const reached = before.map(({ code, level }) => `${percent(level)} of each ${code} debt`);
  return (
    <section>
      <h2>The payout rule</h2>
      {before.length > 0 ? (
        <p>
          An earlier round reached {reached.join(" and ")}. That is the dashed line. New money first
          goes to anyone below the line, until they reach it too. After that, everyone gets the same
          share of what they are still owed. Fractions are rounded down.
        </p>
      ) : (
        <p>
          Nobody was paid before this repayment, so everyone gets the same share of what they are
          owed. Fractions are rounded down.
        </p>
      )}
      {children}
    </section>
  );
}

export function Hash({ text, expected }: { text: string; expected?: string }) {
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

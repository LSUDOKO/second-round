import { useCallback, useEffect, useState } from "react";
import { contractLink, txLink } from "../../src/lib/endpoints";
import columns from "../art/columns.webp";
import { BLOCKED } from "../standing";
import { type Debts, money } from "../tables";
import { Address, Intro } from "../ui";
import { Audit } from "./audit";
import { Asset, Hash, Rule } from "./parts";
import type { Opened } from "./tools";

/** The Stellar SDK is only sent to someone who opens a repayment by its address. */
const load = () => import("./tools");
/** One transaction pays this many people. */
const BATCH = 60;
const FIRST_ROWS = 10;

type View =
  { state: "reading" } | { state: "failed"; text: string } | ({ state: "ready" } & Opened);

const failed = async (error: unknown): Promise<View> => ({
  state: "failed",
  text: await load().then(
    ({ describe }) => describe(error),
    () => "The page could not load the rest of itself. Reload it and try again.",
  ),
});

/** Any repayment that runs our code, found by its contract address alone. */
export function Open({ contract }: { contract: string }) {
  const [view, setView] = useState<View>({ state: "reading" });
  const refresh = useCallback(async () => {
    const next = await load()
      .then((tools) => tools.open(contract))
      .then((opened): View => ({ state: "ready", ...opened }), failed);
    setView(next);
  }, [contract]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const ready = view.state === "ready" ? view : undefined;
  return (
    <>
      <Intro title={ready?.table.name ?? "A repayment on testnet"} art={columns}>
        <p>
          Everything here is read from the contract and checked against its published table. Anyone
          can open this page and send the money that is waiting.
        </p>
      </Intro>
      <div aria-live="polite">
        {view.state === "reading" && <p>Checking the contract and its table.</p>}
        {view.state === "failed" && <p className="problem">{view.text}</p>}
      </div>
      {ready && (
        <>
          {ready.table.assets.map((debts, i) => {
            const pool = ready.pools[i];
            return (
              pool &&
              !ready.cancelled && (
                <Waiting
                  key={debts.asset}
                  contract={contract}
                  debts={debts}
                  pool={pool}
                  refresh={refresh}
                />
              )
            );
          })}
          {ready.table.assets.map((debts, i) => (
            <Asset key={debts.asset} table={ready.table} debts={debts} pool={ready.pools[i]} />
          ))}
          <Audit contract={contract} table={ready.table.text} />
          <Rule table={ready.table} />
          <Facts contract={contract} opened={ready} />
        </>
      )}
    </>
  );
}

type WaitingProps = {
  contract: string;
  debts: Debts;
  pool: Opened["pools"][number];
  refresh: () => Promise<void>;
};
type Sending = { done: number; of: number; hashes: string[]; paid: bigint; problem?: string };

function Waiting({ contract, debts, pool, refresh }: WaitingProps) {
  const [sending, setSending] = useState<Sending>();
  const [all, setAll] = useState(false);
  const busy = sending !== undefined && sending.done < sending.of && !sending.problem;
  const ready = pool.waiting.filter(({ block }) => !block);
  const stuck = pool.waiting.filter(({ block }) => block);
  const total = (some: typeof ready) => money(some.reduce((sum, { due }) => sum + due, 0n));

  const send = async () => {
    if (busy) return;
    let now: Sending = { done: 0, of: ready.length, hashes: [], paid: 0n };
    setSending(now);
    const { sendTo, describe } = await load();
    try {
      while (now.done < now.of) {
        const { hash, paid } = await sendTo(
          contract,
          debts,
          ready.slice(now.done, now.done + BATCH),
        );
        now = {
          ...now,
          done: Math.min(now.done + BATCH, now.of),
          paid: now.paid + paid,
          hashes: hash ? [...now.hashes, hash] : now.hashes,
        };
        setSending(now);
      }
    } catch (error) {
      setSending({ ...now, problem: describe(error) });
    }
    await refresh();
  };

  return (
    <section>
      <h2>Who is waiting for {debts.code}</h2>
      {pool.waiting.length === 0 && !sending && (
        <p className="good">Nobody. Everything that came back has reached its owner.</p>
      )}
      {(ready.length > 0 || busy) && (
        <>
          <p>
            {ready.length === 1 ? "1 person" : `${ready.length} people`} can be paid right now,{" "}
            {total(ready)} {debts.code} in all. Anyone may send it, because the contract decides who
            gets what. You need no wallet, and our service pays the network fee.
          </p>
          <button type="button" aria-disabled={busy} onClick={send}>
            {ready.length === 1 ? "Send it" : `Send it to all ${ready.length}`}
          </button>
        </>
      )}
      <div aria-live="polite">
        {busy && (
          <p>
            Sending. {sending.done} of {sending.of} done.
          </p>
        )}
        {sending && !busy && sending.paid > 0n && (
          <p className="good">
            Sent {money(sending.paid)} {debts.code}.
          </p>
        )}
        {sending?.problem && <p className="problem">{sending.problem}</p>}
      </div>
      {sending && sending.hashes.length > 0 && (
        <ul className="plainlist">
          {sending.hashes.map((hash, i) => (
            <li key={hash}>
              <a href={txLink(hash)}>Transaction {i + 1}</a>
            </li>
          ))}
        </ul>
      )}
      {stuck.length > 0 && (
        <>
          <h3>{stuck.length === 1 ? "1 person" : `${stuck.length} people`} could not be paid</h3>
          <p>
            {total(stuck)} {debts.code} stays reserved for them. Send them{" "}
            <a href={`/claim/?contract=${contract}`}>the claim link</a>.
          </p>
          <table>
            <caption className="hidden">Who could not be paid, and what would fix it</caption>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">{debts.code}</th>
                <th scope="col" className="text">
                  Why
                </th>
                <th scope="col" className="text">
                  What fixes it
                </th>
              </tr>
            </thead>
            <tbody>
              {(all ? stuck : stuck.slice(0, FIRST_ROWS)).map(({ row, payTo, due, block }) => {
                const [why, fix] = block ? BLOCKED[block](debts.code) : [];
                return (
                  <tr key={row}>
                    <th scope="row">
                      <Address id={payTo} network="testnet" />
                    </th>
                    <td data-label={debts.code}>{money(due)}</td>
                    <td data-label="Why" className="text">
                      {why}
                    </td>
                    <td data-label="What fixes it" className="text">
                      {fix}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {stuck.length > FIRST_ROWS && !all && (
            <button type="button" className="second" onClick={() => setAll(true)}>
              Show all {stuck.length} people
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Facts({ contract, opened }: { contract: string; opened: Opened }) {
  const { table, fileHash, locksAt, cancelled, budget } = opened;
  return (
    <section>
      <h2>Check it yourself</h2>
      <dl className="facts">
        <dt>Contract</dt>
        <dd>
          <a className="mono whole" href={contractLink(contract)}>
            {contract}
          </a>
          <strong className="good">Runs the code in our repository</strong>
        </dd>
        <dt>State</dt>
        <dd>
          {cancelled
            ? "Cancelled"
            : locksAt > new Date()
              ? `In its notice period until ${locksAt.toLocaleString()}. The lead can still change the table.`
              : "Locked. The table can no longer change, and the lead has no power left."}
        </dd>
        <dt>Objections</dt>
        <dd>
          <a href={`/check/?do=object&contract=${contract}`}>
            {locksAt > new Date()
              ? "Read them, or object"
              : "Read what people said before it locked"}
          </a>
        </dd>
        <dt>XLM left to help people open accounts and trustlines</dt>
        <dd>{money(budget)}</dd>
        <dt>Table hash (SHA-256)</dt>
        <dd>
          <Hash text={table.text} expected={fileHash} />
        </dd>
        <dt>Table file</dt>
        <dd>
          <a href={`/api/tables/${fileHash}`} download="table.json">
            Download the table
          </a>
        </dd>
      </dl>
    </section>
  );
}

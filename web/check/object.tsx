import { type FormEvent, useState } from "react";
import saved from "../../deployments/objections.json";
import { txLink } from "../../src/lib/endpoints";
import { Address } from "../ui";
import { WALLETS, type Wallet } from "../wallets";
import type { Opened, Signer } from "./speak";

const load = () =>
  import("./speak").catch(() => {
    throw new Error("The page could not load the rest of itself. Reload it and try again.");
  });
type Tools = Awaited<ReturnType<typeof load>>;

const MAX_BYTES = 500;
const asked = new URLSearchParams(location.search).get("contract");

/** Shows what people said about a table before it locks, and lets the visitor say something. */
export function Objections() {
  const [contract, setContract] = useState(asked ?? saved.repayment);
  const [opened, setOpened] = useState<Opened & { contract: string }>();
  const [text, setText] = useState("");
  const [me, setMe] = useState<Signer>();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState("");
  const bytes = new TextEncoder().encode(text.trim()).length;

  const attempt = async (doing: string, work: (tools: Tools) => Promise<void>) => {
    if (busy) return;
    setBusy(doing);
    setProblem("");
    try {
      const tools = await load();
      await work(tools).catch((error) => setProblem(tools.describe(error)));
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy("");
  };
  const show = async (tools: Tools, id: string) =>
    setOpened({ ...(await tools.open(id)), contract: id });

  const open = (event: FormEvent) => {
    event.preventDefault();
    setOpened(undefined);
    setSent("");
    attempt("Reading the repayment.", (tools) => show(tools, contract.trim()));
  };
  const speak = (wallet?: Wallet | "passkey") =>
    attempt(
      wallet === "passkey"
        ? "Use your passkey when the browser asks. The first time it asks twice."
        : wallet
          ? `Approve it in ${wallet}.`
          : "Opening a test account, then sending.",
      async (tools) => {
        const id = opened?.contract ?? "";
        const who = await tools.speaker(wallet);
        const { hash } = await tools.say(id, who, text);
        setMe(who);
        setSent(hash);
        setText("");
        await show(tools, id);
      },
    );
  const settle = (who: Signer) =>
    attempt("Withdrawing it.", async (tools) => {
      const id = opened?.contract ?? "";
      const { hash } = await tools.settle(id, who);
      setSent(hash);
      await show(tools, id);
    });

  const canSpeak = opened && !opened.cancelled && opened.locksAt > new Date();
  return (
    <>
      <form className="claim glass" onSubmit={open}>
        <label htmlFor="contract">Repayment contract</label>
        <p id="contract-hint" className="hint">
          The one filled in is a test. Its table stays open for a year, so that you can try this.
        </p>
        <input
          id="contract"
          className="mono"
          value={contract}
          onChange={(event) => setContract(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="contract-hint"
          required
        />
        <button type="submit" aria-disabled={Boolean(busy)}>
          Read the objections
        </button>
      </form>
      {opened && <State {...opened} />}
      {canSpeak && (
        <form className="claim glass" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor="text">What is wrong with the table?</label>
          <p id="text-hint" className="hint">
            Everyone can read this for ever, with your address. {bytes} of {MAX_BYTES} bytes.
          </p>
          <textarea
            id="text"
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-describedby="text-hint"
            aria-invalid={bytes > MAX_BYTES}
          />
          <p className="buttons">
            {WALLETS.map((name) => (
              <button
                key={name}
                type="button"
                aria-disabled={Boolean(busy)}
                onClick={() => speak(name)}
              >
                Object with {name}
              </button>
            ))}
            <button type="button" aria-disabled={Boolean(busy)} onClick={() => speak("passkey")}>
              Object with a passkey
            </button>
            <button
              type="button"
              className="second"
              aria-disabled={Boolean(busy)}
              onClick={() => speak()}
            >
              Object with a test account
            </button>
          </p>
          <p className="hint">
            No wallet? A passkey makes an address in this browser, with no seed phrase and no XLM.
            That kind of account is new and nobody outside has reviewed it, so we offer it on
            testnet only.
          </p>
        </form>
      )}
      <div aria-live="polite" className="answer">
        {busy && <p>{busy}</p>}
        {problem && <p className="problem">{problem}</p>}
        {sent && !busy && (
          <p className="good">
            It is on the ledger. <a href={txLink(sent)}>See the transaction</a>
          </p>
        )}
      </div>
      {opened && opened.made.length > 0 && <List {...opened} me={me} settle={settle} />}
    </>
  );
}

function State({ table, locksAt, cancelled, made }: Opened) {
  const waiting = made.filter(({ withdrawn, answer }) => !withdrawn && !answer).length;
  const when = locksAt.toLocaleString();
  return (
    <dl className="facts">
      <dt>Table</dt>
      <dd>
        {table ? `${table.name}, ${table.people.size} addresses` : "Nobody shared the file here."}
      </dd>
      <dt>Can it still change?</dt>
      <dd>
        {cancelled
          ? "It was cancelled. Nothing will be paid."
          : locksAt > new Date()
            ? `Yes, until ${when}. After that nobody can change it, and nobody can object.`
            : `No. It locked on ${when}.`}
      </dd>
      <dt>Objections</dt>
      <dd>
        {made.length === 0 ? "None" : `${made.length}, of which ${waiting} have no answer yet`}
      </dd>
    </dl>
  );
}

type ListProps = Opened & { me?: Signer; settle: (who: Signer) => void };

function List({ made, table, me, settle }: ListProps) {
  return (
    <section>
      <h2>What people said</h2>
      <p>Anyone can write here, and we did not check any of it. The newest is first.</p>
      <ol className="said">
        {made.toReversed().map((one) => (
          <li key={one.number}>
            <p className="hint">
              <Address id={`${one.who}`} network="testnet" /> on {one.madeAt.toLocaleDateString()}.{" "}
              {table && (table.people.has(`${one.who}`) ? "In the table. " : "Not in the table. ")}
              {!one.current && "About an earlier table. "}
              {one.withdrawn && "Withdrawn."}
            </p>
            <blockquote>{one.text}</blockquote>
            {one.answer && (
              <p>
                <strong>The lead answered:</strong> {one.answer}
              </p>
            )}
            {me?.address === `${one.who}` && !one.withdrawn && (
              <p>
                <button type="button" className="second" onClick={() => settle(me)}>
                  Withdraw it
                </button>
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

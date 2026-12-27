import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { readUnclaimed, type Unclaimed } from "../../src/comet/unclaimed";
import { PUBLIC_HORIZON_URL } from "../../src/lib/endpoints";
import type { Step } from "../../src/lib/story";
import { wrong } from "../address";
import { Alerts } from "../alerts";
import vault from "../art/vault.webp";
import { Save } from "../save";
import { ANY_ADDRESS, SignerChoice } from "../signer";
import { money, short } from "../tables";
import { Intro, mount } from "../ui";
import { WALLETS, type Wallet } from "../wallets";
import { toCalendar } from "./calendar";

type Reading =
  { state: "loading" } | { state: "failed" } | { state: "ready"; balances: Unclaimed[]; at: Date };

const DAY = 24 * 60 * 60 * 1000;
const day = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
const codeOf = (asset: string) => asset.split(":")[0] ?? asset;
const people = (count: number) => `${count} ${count === 1 ? "address" : "addresses"}`;

function Waiting() {
  const [reading, setReading] = useState<Reading>({ state: "loading" });
  const load = useCallback(() => {
    setReading({ state: "loading" });
    readUnclaimed().then(
      (balances) => setReading({ state: "ready", balances, at: new Date() }),
      () => setReading({ state: "failed" }),
    );
  }, []);
  useEffect(load, [load]);

  const balances = reading.state === "ready" ? reading.balances : [];
  const totals = new Map<string, bigint>();
  for (const { asset, amount } of balances) totals.set(asset, (totals.get(asset) ?? 0n) + amount);
  const dates = balances.flatMap((one) => one.takeBackFrom ?? []);
  const first = dates.length ? new Date(Math.min(...dates.map(Number))) : undefined;

  return (
    <>
      <section>
        <h2>Still on the ledger right now</h2>
        <p role="status" className="reading">
          {reading.state === "loading" && "Reading the main network."}
          {reading.state === "failed" && "The main network did not answer. "}
          {reading.state === "ready" &&
            `Read from the main network at ${reading.at.toLocaleTimeString()}. `}
          {reading.state !== "loading" && (
            <button type="button" className="plain" onClick={load}>
              Read again
            </button>
          )}
        </p>
        {reading.state === "ready" && (
          <dl className="figures">
            <div>
              <dt>Payments not collected</dt>
              <dd>
                {balances.length}, for {people(new Set(balances.map(({ to }) => to)).size)}
              </dd>
            </div>
            {[...totals].map(([asset, amount]) => (
              <div key={asset}>
                <dt>{codeOf(asset)}</dt>
                <dd>{money(amount)}</dd>
              </div>
            ))}
            {first && (
              <div>
                <dt>The payer may take back from</dt>
                <dd>{day.format(first)}</dd>
              </div>
            )}
          </dl>
        )}
      </section>
      {reading.state === "ready" && <Find balances={balances} />}
    </>
  );
}

type Answer = { address: string; problem?: string; found: Unclaimed[] };

function Find({ balances }: { balances: Unclaimed[] }) {
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer>();

  const find = (typed: string) => {
    const address = typed.trim().toUpperCase();
    const problem = wrong(address);
    setText(problem && address.startsWith("S") ? "" : address);
    setAnswer({ address, problem, found: balances.filter(({ to }) => to === address) });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    find(text);
  };

  return (
    <section className="lookup glass" aria-label="Find an address">
      <form onSubmit={submit}>
        <label htmlFor="address">Your Stellar address</label>
        <p id="hint" className="hint">
          The search happens in this page. What you type is not sent anywhere, unless you ask for
          alerts on Telegram.
        </p>
        <div className="field">
          <input
            id="address"
            className="mono"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="hint problem"
            aria-invalid={Boolean(answer?.problem)}
          />
          <button type="submit">Find my money</button>
        </div>
        {balances[0] && (
          <button type="button" className="plain" onClick={() => find(balances[0]?.to ?? "")}>
            Show an address from the list
          </button>
        )}
      </form>
      <div aria-live="polite">
        <p id="problem" className={answer?.problem && "problem"}>
          {answer?.problem}
        </p>
        {answer && !answer.problem && <Found {...answer} />}
      </div>
    </section>
  );
}

function Found({ address, found }: Answer) {
  if (!found.length) {
    return (
      <p>
        Nothing from the Comet payout is waiting for {short(address)}. Money that was sent straight
        to it, or was already collected, is not listed here.
      </p>
    );
  }
  const calendar = toCalendar(found);
  return (
    <div className="answer">
      <h2>
        <span className="mono whole">{address}</span>
      </h2>
      {found.map(({ id, asset, amount, takeBackFrom }) => (
        <article key={id}>
          <dl className="figures">
            <div>
              <dt>Waiting for this address</dt>
              <dd>
                {money(amount)} {codeOf(asset)}
              </dd>
            </div>
            <div>
              <dt>The payer may take it back from</dt>
              <dd>{takeBackFrom ? day.format(takeBackFrom) : "See the ledger"}</dd>
            </div>
            {takeBackFrom && (
              <div>
                <dt>Days left until then</dt>
                <dd>{Math.max(0, Math.floor((Number(takeBackFrom) - Date.now()) / DAY))}</dd>
              </div>
            )}
          </dl>
          <dl className="next">
            <dt>How to collect it</dt>
            <dd>
              Use a wallet that supports claimable balances, and choose this balance there. The
              address needs an account and a trustline for {codeOf(asset)} first. This site never
              signs anything on the main network.
            </dd>
            <dt>The balance on the ledger</dt>
            <dd>
              <a href={`${PUBLIC_HORIZON_URL}/claimable_balances/${id}`}>{short(id)}</a>
            </dd>
          </dl>
        </article>
      ))}
      <p>
        <strong>Nobody needs your secret key to give you this money.</strong> If a message or a site
        asks for it, it is a theft.
      </p>
      {calendar && (
        <p>
          <Save
            name="comet-payout.ics"
            type="text/calendar"
            text={calendar}
            label="Put a reminder in my calendar"
          />
        </p>
      )}
      {address.startsWith("G") && <Alerts address={address} />}
    </div>
  );
}

type Phase = "idle" | "running" | "sign" | "done" | "failed";
const BUTTON: Record<Phase, string> = {
  idle: "Leave 25 MOCK for me",
  running: "Running on testnet",
  sign: "Sign and collect 25 MOCK",
  done: "Practise again",
  failed: "Start again",
};

function Practice() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [wallet, setWallet] = useState<Wallet>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [problem, setProblem] = useState("");
  const sign = useRef(() => {});
  const busy = phase === "running" || phase === "sign";

  const start = async () => {
    setPhase("running");
    setSteps([]);
    setProblem("");
    // The Stellar SDK and the wallet are only sent to someone who practises.
    const tools = await import("./practice").catch(() => undefined);
    if (!tools) {
      setProblem("The page could not load the rest of itself. Reload it and try again.");
      return setPhase("failed");
    }
    try {
      const visitor = wallet ? await tools.wallet(wallet) : tools.throwaway();
      const ready = () =>
        new Promise<void>((resolve) => {
          sign.current = () => {
            setPhase("running");
            resolve();
          };
          setPhase("sign");
        });
      await tools.practise({ ...visitor, ready }, (step) => setSteps((all) => [...all, step]));
      setPhase("done");
    } catch (error) {
      setProblem(tools.describe(error));
      setPhase("failed");
    }
  };

  return (
    <section>
      <h2>Practise collecting one on testnet</h2>
      <p>
        We leave 25 MOCK, which is pretend money, for a new address that has no account, with the
        same 182-day condition. A sponsor lends the XLM for the account and the trustline and pays
        the fee, so one signature collects it.
      </p>
      <form
        className="play glass"
        onSubmit={(event) => {
          event.preventDefault();
          if (phase === "sign") sign.current();
          else if (!busy) start();
        }}
      >
        <SignerChoice
          wallets={WALLETS}
          about={ANY_ADDRESS}
          legend="How will you sign?"
          wallet={wallet}
          choose={setWallet}
          busy={busy}
        />
        <div className="go">
          <button type="submit" aria-disabled={phase === "running"}>
            {BUTTON[phase]}
          </button>
          <p role="status">
            {phase === "idle" && "It takes about 20 seconds."}
            {phase === "running" && "Working on testnet."}
            {phase === "sign" &&
              "The money is waiting. One signature opens the account and collects it."}
            {phase === "done" && "Collected. Each link opens a public explorer."}
          </p>
        </div>
      </form>
      <div className="story" aria-busy={busy}>
        <ol>
          {steps.map(({ text, link }) => (
            <li key={text}>{link ? <a href={link}>{text}</a> : text}</li>
          ))}
        </ol>
      </div>
      {problem && (
        <p role="alert" className="problem">
          {problem}
        </p>
      )}
    </section>
  );
}

mount(
  "/unclaimed/",
  <>
    <Intro title="Money nobody has collected yet" art={vault}>
      <p>
        After the Comet exploit, 113 payments could not be sent straight to the person. Each was
        left on the ledger as a claimable balance. These are the ones still waiting.
      </p>
      <p>
        <a href="/repayment/?table=comet">Our table for the incident</a> counts them as paid, even
        if the payer takes one back later. Only a table built after that would count it as owed
        again.
      </p>
    </Intro>
    <p className="notice">
      <strong>This is real money, and this page only reads it.</strong> Others made the payout, and
      we have no connection to them.
    </p>
    <Waiting />
    <Practice />
  </>,
);

import { useEffect, useRef, useState } from "react";
import type { Step } from "../../src/lib/story";
import coin from "../art/coin.webp";
import { money } from "../tables";
import { Bar, Intro, Key, mount } from "../ui";

type Chapter = { title: string; steps: Step[] };
type Phase = "idle" | "running" | "sign" | "done" | "failed";

/** The four people in the story. Each is owed 100, and round one paid Ana and Ben 40. */
const OWED = 1_000_000_000n;
const BEFORE: Record<string, bigint> = { Ana: 400_000_000n, Ben: 400_000_000n, Cam: 0n, Dee: 0n };

const BUTTON: Record<Phase, string> = {
  idle: "Start the repayment",
  running: "Running on testnet",
  sign: "Sign and collect 40 MOCK",
  done: "Run it again",
  failed: "Start again",
};

function Try() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [wallet, setWallet] = useState(false);
  const [address, setAddress] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [problem, setProblem] = useState("");
  const sign = useRef(() => {});
  const button = useRef<HTMLButtonElement>(null);
  const busy = phase === "running" || phase === "sign";

  useEffect(() => {
    if (phase === "sign") button.current?.scrollIntoView({ block: "nearest" });
  }, [phase]);

  const say = (step: Step) =>
    setChapters((before) => {
      if (step.chapter) return [...before, { title: step.text, steps: [] }];
      const last = before.at(-1);
      if (!last) return before;
      return [...before.slice(0, -1), { ...last, steps: [...last.steps, step] }];
    });

  const start = async () => {
    setPhase("running");
    setChapters([]);
    setProblem("");
    setAddress("");
    // The Stellar SDK and the wallet are only sent to someone who starts a run.
    const player = await import("./play").catch(() => undefined);
    if (!player) {
      setProblem("The page could not load the rest of itself. Reload it and try again.");
      setPhase("failed");
      return;
    }
    try {
      const visitor = wallet ? await player.varial() : player.throwaway();
      setAddress(visitor.address);
      const ready = () =>
        new Promise<void>((resolve) => {
          sign.current = () => {
            setPhase("running");
            resolve();
          };
          setPhase("sign");
        });
      await player.play({ ...visitor, ready }, say);
      setPhase("done");
    } catch (error) {
      setProblem(player.describe(error));
      setPhase("failed");
    }
  };

  const received = chapters.flatMap((c) => c.steps).findLast((step) => step.received)?.received;

  return (
    <>
      <form
        className="play glass"
        onSubmit={(event) => {
          event.preventDefault();
          if (phase === "sign") sign.current();
          else if (!busy) start();
        }}
      >
        <fieldset disabled={busy}>
          <legend>How will you sign as Dee?</legend>
          <label>
            <input type="radio" name="signer" checked={!wallet} onChange={() => setWallet(false)} />
            <span>
              With a throwaway key
              <small>Made in this page and forgotten when you close it.</small>
            </span>
          </label>
          <label>
            <input type="radio" name="signer" checked={wallet} onChange={() => setWallet(true)} />
            <span>
              With my Varial wallet
              <small>
                It must be set to Testnet. A new address works best, because it can have no account.
              </small>
            </span>
          </label>
        </fieldset>
        <div className="go">
          <button type="submit" ref={button} aria-disabled={phase === "running"}>
            {BUTTON[phase]}
          </button>
          <p role="status">
            {phase === "idle" && "It takes about two minutes. Keep this page open."}
            {phase === "running" && (chapters.at(-1)?.title ?? "Getting ready")}
            {phase === "sign" &&
              "Your turn. Dee is due 40 MOCK and cannot receive it yet. One signature opens what is missing and collects it."}
            {phase === "done" &&
              "Finished. Each link below opens a public explorer, where you can check what happened."}
          </p>
        </div>
      </form>
      {address && (
        <p>
          You are Dee: <span className="mono whole">{address}</span>
        </p>
      )}

      <ol className="people">
        {Object.entries(BEFORE).map(([name, prior]) => {
          const paid = received?.[name] ?? 0n;
          return (
            <li key={name}>
              <span className="who">{name === "Dee" ? "Dee (you)" : name}</span>
              <Bar owed={OWED} prior={prior} paid={paid} level={0.4} />
              <span className="sum">
                {money(prior + paid)} of {money(OWED)} MOCK
              </span>
            </li>
          );
        })}
      </ol>
      <Key show={["before", "here", "level"]} />

      <div className="story" aria-busy={busy}>
        {chapters.map(({ title, steps }) => (
          <section key={title}>
            <h2>{title}</h2>
            <ol>
              {steps.map(({ text, link }, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: steps are only ever added at the end
                <li key={i}>{link ? <a href={link}>{text}</a> : text}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      {problem && (
        <p role="alert" className="problem">
          {problem}
        </p>
      )}
    </>
  );
}

mount(
  "/try/",
  <>
    <Intro title="Run a whole repayment" art={coin}>
      <p>
        Your browser creates a new contract on testnet, publishes a table of four people, waits out
        a short notice period, and pays them as 200 MOCK comes back in two parts. MOCK is pretend
        money. You are Dee, who has no trustline for it and perhaps no Stellar account at all.
      </p>
    </Intro>
    <Try />
  </>,
);

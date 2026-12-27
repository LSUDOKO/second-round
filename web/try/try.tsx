import { useEffect, useRef, useState } from "react";
import type { Step } from "../../src/lib/story";
import coin from "../art/coin.webp";
import { ANY_ADDRESS, SignerChoice } from "../signer";
import { money } from "../tables";
import { Bar, Intro, Key, mount } from "../ui";
import { WALLETS, type Wallet } from "../wallets";

type Chapter = { title: string; steps: Step[] };
type Phase = "idle" | "running" | "sign" | "done" | "failed";

/** The four people in the story. Each is owed 100, and round one paid Ana and Ben 40. */
const OWED = 1_000_000_000n;
const BEFORE: Record<string, bigint> = { Ana: 400_000_000n, Ben: 400_000_000n, Cam: 0n, Dee: 0n };

/** The chapters of the story in `src/lib/story.ts`. */
const PARTS = 5;

const BUTTON: Record<Phase, string> = {
  idle: "Start the repayment",
  running: "Running on testnet",
  sign: "Sign and collect 40 MOCK",
  done: "Run it again",
  failed: "Start again",
};

function Try() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [wallet, setWallet] = useState<Wallet>();
  const [address, setAddress] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [problem, setProblem] = useState("");
  const sign = useRef(() => {});
  const button = useRef<HTMLButtonElement>(null);
  const busy = phase === "running" || phase === "sign";
  const [seconds, setSeconds] = useState(0);

  // The clock is for the eye only. A screen reader hears each part once, not every second.
  useEffect(() => {
    if (!busy) return;
    const began = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);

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
    setSeconds(0);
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
      const visitor = wallet ? await player.wallet(wallet) : player.throwaway();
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
        <SignerChoice
          legend="How will you sign as Dee?"
          wallets={WALLETS}
          about={ANY_ADDRESS}
          wallet={wallet}
          choose={setWallet}
          busy={busy}
        />
        <div className="go">
          <button type="submit" ref={button} aria-disabled={phase === "running"}>
            {BUTTON[phase]}
          </button>
          <p role="status">
            {phase === "idle" && "It takes about two minutes. Keep this page open."}
            {phase === "running" &&
              (chapters.length
                ? `Part ${chapters.length} of ${PARTS}. ${chapters.at(-1)?.title}`
                : "Getting ready")}
            {phase === "sign" &&
              "Your turn. Dee is due 40 MOCK and cannot receive it yet. One signature opens what is missing and collects it."}
            {phase === "done" &&
              "Finished. Each link below opens a public explorer, where you can check what happened."}
          </p>
        </div>
        {phase !== "idle" && (
          <p className="progress">
            <progress
              aria-label="Parts of the repayment that are done"
              max={PARTS}
              value={phase === "done" ? PARTS : Math.max(chapters.length - 1, 0)}
            />
            <span aria-hidden="true">
              {Math.floor(seconds / 60)}:{`${seconds % 60}`.padStart(2, "0")}
            </span>
          </p>
        )}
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

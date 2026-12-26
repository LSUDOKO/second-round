import { useRef, useState } from "react";
import { SignerChoice } from "../signer";
import { LEAD_WALLETS, type LeadWallet } from "../wallets";
import type { Lead, Step } from "./tools";

/** The Stellar SDK and the wallets are only sent to someone who does something here. */
const load = () => import("./tools");
type Tools = Awaited<ReturnType<typeof load>>;
export type Doing = { tools: Tools; say: (step: Step) => void; who: () => Promise<Lead> };

/** Runs one thing at a time, shows how it goes, and remembers who signs. */
export function useWork() {
  const [wallet, setWallet] = useState<LeadWallet>();
  const [me, setMe] = useState<Lead>();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [asking, setAsking] = useState(false);
  const sign = useRef(() => {});
  const running = useRef(false);

  const ready = () =>
    new Promise<void>((resolve) => {
      sign.current = () => {
        setAsking(false);
        resolve();
      };
      setAsking(true);
    });

  /** Returns whether it worked. A failure is shown, and nothing that was done is lost. */
  const run = async (doing: string, work: (doing: Doing) => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(doing);
    setProblem("");
    const tools = await load().catch(() => undefined);
    let failed = tools
      ? ""
      : "The page could not load the rest of itself. Reload it and try again.";
    if (tools) {
      const who = async () => {
        if (me) return me;
        const found = await tools.lead(wallet, ready);
        setMe(found);
        return found;
      };
      const say = (step: Step) => setSteps((before) => [...before, step]);
      await work({ tools, say, who }).catch((error) => {
        failed = tools.describe(error);
      });
    }
    setProblem(failed);
    setAsking(false);
    setBusy("");
    running.current = false;
    return !failed;
  };

  return { wallet, setWallet, me, busy, problem, steps, asking, sign, run };
}
export type Work = ReturnType<typeof useWork>;

/** Who signs. It cannot change once the page has used it, because the money is in that account. */
export function Who({ work, legend }: { work: Work; legend: string }) {
  if (work.me) {
    return (
      <p>
        You sign as <span className="mono whole">{work.me.address}</span>
      </p>
    );
  }
  return (
    <SignerChoice
      legend={legend}
      wallets={LEAD_WALLETS}
      about="It must be set to Testnet. It pays the network fees with test XLM."
      wallet={work.wallet}
      choose={work.setWallet}
      busy={Boolean(work.busy)}
    />
  );
}

export function Progress({ work: { busy, problem, steps, asking, sign } }: { work: Work }) {
  return (
    <>
      {steps.length > 0 && (
        <ol className="plainlist">
          {steps.map(({ text, link }, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: steps are only ever added at the end
            <li key={i}>{link ? <a href={link}>{text}</a> : text}</li>
          ))}
        </ol>
      )}
      <div aria-live="polite" className="answer">
        {busy && !asking && <p>{busy}</p>}
        {asking && <p>Albedo opens in a window, and browsers only allow that after a click.</p>}
      </div>
      {asking && (
        <p>
          <button type="button" onClick={() => sign.current()}>
            Open Albedo
          </button>
        </p>
      )}
      {problem && (
        <p role="alert" className="problem">
          {problem}
        </p>
      )}
    </>
  );
}

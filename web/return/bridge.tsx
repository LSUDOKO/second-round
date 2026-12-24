import { type FormEvent, useState } from "react";
import saved from "../../deployments/cross-chain.json";
import { CHAINS, type Chain } from "../../src/lib/chains";
import { money } from "../tables";
import { Address } from "../ui";
import { Arrived, load, type Shown } from "./receipt";
import type { Crossed } from "./tools";

type View =
  | { state: "idle" }
  | { state: "busy"; text: string }
  | { state: "problem"; text: string }
  | { state: "done"; crossed: Crossed; receipts: Shown[] };

/** USDC that ended up on another chain comes back through Circle's own bridge. */
export function Bridge() {
  const [contract, setContract] = useState(saved.contract);
  const [chain, setChain] = useState<Chain>(26);
  const [hash, setHash] = useState("");
  const [amount, setAmount] = useState("1");
  const [view, setView] = useState<View>({ state: "idle" });
  const busy = view.state === "busy";
  const repayment = contract.trim();

  const attempt = async (work: (tools: Awaited<ReturnType<typeof load>>) => Promise<View>) => {
    if (busy) return;
    setView({ state: "busy", text: "Starting." });
    try {
      const tools = await load();
      setView(
        await work(tools).catch(
          (error): View => ({ state: "problem", text: tools.describe(error) }),
        ),
      );
    } catch (error) {
      setView({ state: "problem", text: (error as Error).message });
    }
  };
  const bring = async (tools: Awaited<ReturnType<typeof load>>, burned: string): Promise<View> => {
    const crossed = await tools.bringHome(chain, burned, (text) =>
      setView({ state: "busy", text }),
    );
    const receipts = crossed.transaction ? await tools.follow(crossed.to, crossed.transaction) : [];
    return { state: "done", crossed, receipts: receipts.map((one) => ({ ...one, named: false })) };
  };
  const finish = (event: FormEvent) => {
    event.preventDefault();
    attempt((tools) => bring(tools, hash.trim()));
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    attempt(async (tools) => {
      setView({
        state: "busy",
        text: "Checking that the repayment can use it. Then your wallet asks twice: to allow the USDC, and to send it.",
      });
      const { burnWithWallet } = await import("./wallet");
      const burned = await burnWithWallet(chain, repayment, amount.trim());
      setHash(burned);
      return bring(tools, burned);
    });
  };
  const choose = (
    <>
      <label htmlFor="chain">Where the USDC is</label>
      <select
        id="chain"
        value={chain}
        onChange={(event) => setChain(Number(event.target.value) as Chain)}
      >
        {Object.entries(CHAINS).map(([id, { name }]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </>
  );

  return (
    <section>
      <h2>Bring USDC from another chain</h2>
      <p>
        Stolen money often leaves Stellar. When it is found as USDC on another chain, Circle can
        burn it there and mint it here, straight into the repayment. Nobody holds it on the way.
      </p>
      <form className="claim glass" onSubmit={send}>
        {choose}
        <label htmlFor="crossing-contract">Which repayment gets it</label>
        <p id="crossing-hint" className="hint">
          This one is an open testnet repayment in test USDC.
        </p>
        <input
          id="crossing-contract"
          className="mono"
          value={contract}
          onChange={(event) => setContract(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="crossing-hint"
          required
        />
        <label htmlFor="usdc">Test USDC to send</label>
        <input
          id="usdc"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          autoComplete="off"
          required
        />
        <button type="submit" aria-disabled={busy}>
          Send it with my browser wallet
        </button>
      </form>
      <form className="claim glass" onSubmit={finish}>
        <label htmlFor="burned">Or finish one that was already sent</label>
        <p id="burned-hint" className="hint">
          Anyone can do this, because Circle signs where the money must go. Paste the transaction
          from {CHAINS[chain].name}.
        </p>
        <input
          id="burned"
          className="mono"
          value={hash}
          onChange={(event) => setHash(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="burned-hint"
          required
        />
        <p className="buttons">
          <button type="submit" aria-disabled={busy}>
            Bring it in
          </button>
          <button
            type="button"
            className="second"
            onClick={() => {
              setChain(26);
              setHash(saved.burn);
            }}
          >
            Use one we sent
          </button>
        </p>
      </form>
      <div aria-live="polite" className="answer">
        {view.state === "busy" && <p>{view.text}</p>}
        {view.state === "problem" && <p className="problem">{view.text}</p>}
        {view.state === "done" && <Done {...view} />}
      </div>
    </section>
  );
}

function Done({ crossed, receipts }: { crossed: Crossed; receipts: Shown[] }) {
  const { name, tx } = CHAINS[crossed.source];
  return (
    <>
      <h3>
        {money(crossed.amount)} USDC from {name}
      </h3>
      <dl className="facts">
        <dt>Sent by</dt>
        <dd className="mono whole">{crossed.sender}</dd>
        <dt>Burned there</dt>
        <dd>
          <a className="mono whole" href={tx + crossed.burned}>
            {crossed.burned}
          </a>
        </dd>
        <dt>Goes to</dt>
        <dd>
          <Address id={crossed.to} network="testnet" />
        </dd>
      </dl>
      {crossed.transaction ? (
        receipts.map((one) => (
          <Arrived
            key={one.asset}
            {...one}
            contract={crossed.to}
            transaction={crossed.transaction ?? ""}
          />
        ))
      ) : (
        <p className="good">
          It already arrived. It is in{" "}
          <a href={`/repayment/?contract=${crossed.to}`}>the repayment's total</a>.
        </p>
      )}
    </>
  );
}

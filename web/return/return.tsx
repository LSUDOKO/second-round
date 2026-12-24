import { type FormEvent, useState } from "react";
import open from "../../deployments/open.json";
import picture from "../art/return.webp";
import { Intro, mount } from "../ui";
import { Bridge } from "./bridge";
import { Arrived, load, type Shown } from "./receipt";

/** What a visitor sends to try it. The people in the open repayment get 50, 30, 15, 4 and 1. */
const TEST_XLM = "100";

type View =
  | { state: "idle" }
  | { state: "busy"; text: string }
  | { state: "problem"; text: string }
  | { state: "found"; transaction: string; receipts: Shown[] };

const query = new URLSearchParams(location.search);

function Return() {
  const [contract, setContract] = useState(query.get("contract") ?? open.contract);
  const [name, setName] = useState(query.get("from") ?? "");
  const [made, setMade] = useState<{ address?: string; problem?: string }>({});
  const [copied, setCopied] = useState(false);
  const [transaction, setTransaction] = useState(query.get("tx") ?? "");
  const [view, setView] = useState<View>({ state: "idle" });
  const busy = view.state === "busy";
  const repayment = contract.trim();

  const attempt = async (
    text: string,
    work: (tools: Awaited<ReturnType<typeof load>>) => Promise<View>,
  ) => {
    if (busy) return;
    setView({ state: "busy", text });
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
  const follow = async (tools: Awaited<ReturnType<typeof load>>, hash: string): Promise<View> => {
    const receipts = await tools.follow(repayment, hash);
    return {
      state: "found",
      transaction: hash,
      receipts: receipts.map((one) => ({ ...one, named: tools.isFrom(name, one.source) })),
    };
  };

  const make = async (event: FormEvent) => {
    event.preventDefault();
    setCopied(false);
    const tools = await load().catch((error: Error) => error.message);
    if (typeof tools === "string") return setMade({ problem: tools });
    try {
      setMade({ address: await tools.makeAddress(repayment, name) });
    } catch (error) {
      setMade({ problem: tools.describe(error) });
    }
  };
  const practise = () =>
    attempt(
      "Sending test XLM, counting it and reading the receipt. This takes about 20 seconds.",
      async (tools) => {
        const hash = await tools.sendTestXlm(repayment, name, TEST_XLM);
        setTransaction(hash);
        return follow(tools, hash);
      },
    );
  const lookUp = (event: FormEvent) => {
    event.preventDefault();
    attempt("Reading the ledger.", (tools) => follow(tools, transaction.trim().toLowerCase()));
  };

  return (
    <>
      <section>
        <h2>Make an address for one source</h2>
        <form className="claim glass" onSubmit={make}>
          <label htmlFor="contract">Repayment contract</label>
          <p id="contract-hint" className="hint">
            This one is an open testnet repayment that anyone can send test XLM to.
          </p>
          <input
            id="contract"
            className="mono"
            value={contract}
            onChange={(event) => {
              setContract(event.target.value);
              setMade({});
            }}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="contract-hint"
            required
          />
          <label htmlFor="name">Who is sending the money back?</label>
          <p id="name-hint" className="hint">
            An exchange, a bridge, a case number. The ledger will show a number made from it, not
            the name.
          </p>
          <input
            id="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setMade({});
            }}
            autoComplete="off"
            aria-describedby="name-hint"
          />
          <button type="submit">Make the address</button>
        </form>
        <div aria-live="polite" className="answer">
          {made.problem && <p className="problem">{made.problem}</p>}
          {made.address && (
            <>
              <p>Give this address to them, and to nobody else.</p>
              <p className="mono whole">{made.address}</p>
              <p className="buttons">
                <button
                  type="button"
                  className="second"
                  onClick={() =>
                    navigator.clipboard.writeText(made.address ?? "").then(() => setCopied(true))
                  }
                >
                  {copied ? "Copied" : "Copy it"}
                </button>
                <button type="button" aria-disabled={busy} onClick={practise}>
                  Send {TEST_XLM} test XLM to it
                </button>
              </p>
              <p className="hint">
                Addresses that start with W are new in Protocol 30, so some wallets do not know them
                yet. Money sent to the contract's own address, which starts with C, counts just the
                same. It only lacks the mark.
              </p>
            </>
          )}
        </div>
      </section>
      <section>
        <h2>See what a return did</h2>
        <form className="claim glass" onSubmit={lookUp}>
          <label htmlFor="transaction">Transaction hash</label>
          <input
            id="transaction"
            className="mono"
            value={transaction}
            onChange={(event) => setTransaction(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            required
          />
          <button type="submit" aria-disabled={busy}>
            Show the receipt
          </button>
        </form>
        <div aria-live="polite" className="answer">
          {view.state === "busy" && <p>{view.text}</p>}
          {view.state === "problem" && <p className="problem">{view.text}</p>}
          {view.state === "found" &&
            view.receipts.map((one) => (
              <Arrived
                key={one.asset}
                {...one}
                contract={repayment}
                transaction={view.transaction}
              />
            ))}
        </div>
      </section>
    </>
  );
}

mount(
  "/return/",
  <>
    <Intro title="Send stolen money back" art={picture}>
      <p>
        Money rarely comes back at once, or from one place. Give each source its own address. When
        something arrives, everyone can see where it came from and whose share it raised.
      </p>
    </Intro>
    <Return />
    <Bridge />
  </>,
);

import { type FormEvent, useState } from "react";
import open from "../../deployments/open.json";
import { txLink } from "../../src/lib/endpoints";
import type { Receipt } from "../../src/lib/returns";
import picture from "../art/return.webp";
import { money } from "../tables";
import { Address, Intro, mount } from "../ui";

/** What a visitor sends to try it. The people in the open repayment get 50, 30, 15, 4 and 1. */
const TEST_XLM = "100";

const load = () =>
  import("./tools").catch(() => {
    throw new Error("The page could not load the rest of itself. Reload it and try again.");
  });

type Shown = Receipt & { named: boolean };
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
      setMade({ address: tools.returnAddress(repayment, name) });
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

type ArrivedProps = Shown & { contract: string; transaction: string };

function Arrived(one: ArrivedProps) {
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
  </>,
);

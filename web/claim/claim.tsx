import { type FormEvent, useEffect, useState } from "react";
import { txLink } from "../../src/lib/endpoints";
import type { Transfer } from "../../src/lib/history";
import type { Claimed } from "../../src/lib/repayment";
import { wrong } from "../address";
import { Alerts } from "../alerts";
import key from "../art/key.webp";
import { Entry } from "../entry";
import { Save, toCsv } from "../save";
import { money } from "../tables";
import { Address, Intro, mount } from "../ui";
import { WALLETS, type Wallet } from "../wallets";
import type { Mine } from "./collect";
import { fromLink } from "./link";

type Query = { contract: string; table: string; address: string };
type View =
  | { state: "idle" }
  | { state: "looking" }
  | { state: "problem"; text: string }
  | { state: "found"; query: Query; found: Mine[]; cancelled: boolean };
type Signing =
  | { state: "idle" }
  | { state: "signing"; wallet: Wallet }
  | { state: "problem"; text: string }
  | { state: "done"; claims: Claimed[] };

/** The Stellar SDK and the wallet are only sent to someone who looks something up. */
const load = () =>
  import("./collect").catch(() => {
    throw new Error("The page could not load the rest of itself. Reload it and try again.");
  });

async function attempt<T>(work: (tools: Awaited<ReturnType<typeof load>>) => Promise<T>) {
  const tools = await load().catch((error: Error) => error.message);
  if (typeof tools === "string") return { problem: tools };
  try {
    return { value: await work(tools) };
  } catch (error) {
    return { problem: tools.describe(error) };
  }
}

function Claim() {
  const [contract, setContract] = useState(
    () => new URLSearchParams(window.location.search).get("contract") ?? "",
  );
  const [address, setAddress] = useState("");
  const [file, setFile] = useState<File>();
  const [view, setView] = useState<View>({ state: "idle" });
  const [signing, setSigning] = useState<Signing>({ state: "idle" });
  const busy = view.state === "looking" || signing.state === "signing";
  const [asked, setAsked] = useState("");

  const fill = async (wallet: Wallet) => {
    setAsked(`Asking ${wallet} for its address.`);
    const { problem, value } = await attempt((tools) => tools.addressIn(wallet));
    if (value) setAddress(value);
    setAsked(value ? `This is the address ${wallet} is set to.` : (problem ?? ""));
  };

  const lookUp = async (query: Query) => {
    const { problem, value } = await attempt((tools) =>
      tools.lookUp(query.contract, query.table, query.address),
    );
    if (!value) return setView({ state: "problem", text: problem ?? "" });
    if (value.found.length === 0) {
      return setView({ state: "problem", text: "This address is not in this table." });
    }
    setView({ state: "found", query, ...value });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setSigning({ state: "idle" });
    const typed = address.trim().toUpperCase();
    const problem = wrong(typed);
    if (problem) {
      if (typed.startsWith("S")) setAddress("");
      return setView({ state: "problem", text: problem });
    }
    const link = fromLink(contract);
    if ("problem" in link) return setView({ state: "problem", text: link.problem });
    setView({ state: "looking" });
    const repayment = link.contract;
    setContract(repayment);
    const { problem: missing, value: table } = file
      ? { problem: undefined, value: await file.text() }
      : await attempt((tools) => tools.sharedTable(repayment));
    if (table === undefined) return setView({ state: "problem", text: missing ?? "" });
    await lookUp({ contract: repayment, table, address: typed });
  };

  const collect = async (query: Query, payTo: string, wallet: Wallet) => {
    setSigning({ state: "signing", wallet });
    const { problem, value } = await attempt((tools) =>
      tools.collect(query.contract, query.table, payTo, wallet),
    );
    if (!value) return setSigning({ state: "problem", text: problem ?? "" });
    setSigning({ state: "done", claims: value });
    await lookUp(query);
  };

  return (
    <>
      <form className="claim glass" onSubmit={submit}>
        <label htmlFor="contract">Repayment contract, or the link you were sent</label>
        <p id="contract-hint" className="hint">
          The address starts with C, and the recovery team publishes it. A link to another site is
          refused, because copies of recovery sites are sent to people who lost money.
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
        <label htmlFor="table">The published table, if you have the file</label>
        <p id="table-hint" className="hint">
          Without it, this site looks for a copy that was shared. The contract knows the hash of the
          right table, so any other is refused.
        </p>
        <input
          id="table"
          type="file"
          accept=".json,application/json"
          aria-describedby="table-hint"
          onChange={(event) => setFile(event.target.files?.[0])}
        />
        <label htmlFor="address">Your Stellar address</label>
        <p id="address-hint" className="hint">
          No wallet needed to look.
        </p>
        <input
          id="address"
          className="mono"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-describedby="address-hint"
        />
        <fieldset className="from-wallet">
          <legend>Or take it from a wallet</legend>
          {WALLETS.map((name) => (
            <button key={name} type="button" className="second" onClick={() => fill(name)}>
              {name}
            </button>
          ))}
          <p role="status">{asked}</p>
        </fieldset>
        <button type="submit" aria-disabled={busy}>
          Look up
        </button>
      </form>
      <div aria-live="polite" className="answer">
        {view.state === "looking" && <p>Checking the contract and the table.</p>}
        {view.state === "problem" && <p className="problem">{view.text}</p>}
        {view.state === "found" && (
          <Found
            {...view}
            signing={signing}
            collect={(payTo, wallet) => collect(view.query, payTo, wallet)}
          />
        )}
      </div>
    </>
  );
}

type FoundProps = Extract<View, { state: "found" }> & {
  signing: Signing;
  collect: (payTo: string, wallet: Wallet) => void;
};

function Found({ query: { address, contract }, found, cancelled, signing, collect }: FoundProps) {
  const waiting = found.filter(({ due }) => due > 0n);
  const payees = [...new Set(waiting.map(({ debts, index }) => debts.rows[index]?.payTo ?? ""))];
  return (
    <>
      <h2>What this repayment owes you</h2>
      <p className="good">
        The contract runs the Second Round code, and this is the table it was given.
      </p>
      {cancelled && <p className="problem">This repayment was cancelled. Nothing will be paid.</p>}
      {found.map((one) => (
        <Entry key={`${one.debts.asset} ${one.index}`} network="testnet" {...one} />
      ))}
      {!cancelled &&
        payees.map((payTo) =>
          payTo.startsWith("C") ? (
            <p key={payTo}>
              This money goes to a contract, which cannot sign here. Anyone can send it with{" "}
              <code>bun run repay deliver</code>.
            </p>
          ) : payTo !== address ? (
            <p key={payTo}>
              This money is paid to another address. Look up{" "}
              <Address id={payTo} network="testnet" /> to collect it.
            </p>
          ) : (
            <div key={payTo}>
              <p className="buttons">
                {WALLETS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-disabled={signing.state === "signing"}
                    onClick={() => signing.state !== "signing" && collect(payTo, name)}
                  >
                    Collect with {name}
                  </button>
                ))}
              </p>
              <p className="hint">Freighter is now called Varial, so use the first one for it.</p>
            </div>
          ),
        )}
      {address.startsWith("G") &&
        found.some(({ debts, index }) => debts.rows[index]?.payTo === address) && (
          <Alerts address={address} />
        )}
      {signing.state === "signing" && (
        <p>
          Approve it in {signing.wallet}. You sign once for everything. If one asset is refused, it
          asks again for each of the others.
        </p>
      )}
      {signing.state === "problem" && (
        <p role="alert" className="problem">
          {signing.text}
        </p>
      )}
      {found
        .filter(
          ({ now, debts, index }) => now.paid > 0n && debts.rows[index]?.payTo.startsWith("G"),
        )
        .map(({ debts, index }) => debts.rows[index]?.payTo ?? "")
        .filter((payTo, i, all) => all.indexOf(payTo) === i)
        .map((payTo) => (
          <Receipt key={payTo} payTo={payTo} contract={contract} found={found} />
        ))}
      {signing.state === "done" && (
        <ul className="claims">
          {signing.claims.map((claim) => (
            <li key={claim.assets.join()}>
              {"refused" in claim ? (
                <span className="problem">{claim.refused.message}</span>
              ) : (
                <a href={txLink(claim.hash)}>Paid. See the transaction</a>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type ReceiptProps = { payTo: string; contract: string; found: Mine[] };

/** What the ledger says this person got, to keep or to show to someone else. */
function Receipt({ payTo, contract, found }: ReceiptProps) {
  const [payments, setPayments] = useState<Transfer[]>();
  const [problem, setProblem] = useState<string>();
  // Paid again means there is one more to show.
  const paid = found.reduce((sum, { now }) => sum + now.paid, 0n);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new total means a new payment
  useEffect(() => {
    let wanted = true;
    attempt((tools) => tools.paymentsTo(payTo, contract)).then(({ value, problem }) => {
      if (!wanted) return;
      setPayments(value);
      setProblem(problem);
    });
    return () => {
      wanted = false;
    };
  }, [payTo, contract, paid]);
  if (problem) return <p className="problem">The payments could not be listed. {problem}</p>;
  if (!payments) return <p>Reading the payments from the ledger.</p>;
  const helped =
    payments.some(({ asset }) => asset === "native") &&
    !found.some(({ debts }) => debts.asset === "native");
  const code = (asset: string) => (asset === "native" ? "XLM" : asset.split(":")[0]);
  return (
    <>
      <h3>Payments you got</h3>
      <table>
        <caption className="hidden">Payments you got</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Amount</th>
            <th scope="col">Proof</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((one) => (
            <tr key={one.id}>
              <th scope="row">{new Date(one.at).toLocaleString()}</th>
              <td data-label="Amount">
                {money(one.amount)} {code(one.asset)}
              </td>
              <td data-label="Proof">
                <a href={txLink(one.hash)}>Transaction</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {helped && (
        <p className="hint">
          The XLM came from the repayment's budget. It opened your account or a trustline.
        </p>
      )}
      <p>
        <Save
          name="payments.csv"
          type="text/csv"
          text={toCsv(payments)}
          label="Download them as a spreadsheet"
        />
      </p>
    </>
  );
}

mount(
  "/claim/",
  <>
    <Intro title="Collect what a repayment owes you" art={key}>
      <p>
        For any Second Round repayment on testnet. You need its link or its contract address. You do
        not need a Stellar account, a trustline or any XLM.
      </p>
    </Intro>
    <Claim />
    <section>
      <h2>What is checked before your wallet opens</h2>
      <ul>
        <li>
          The contract runs exactly the code in this repository, so your signature can only collect
          this money and open what is missing for it.
        </li>
        <li>The table is the one the contract was given.</li>
        <li>
          Your wallet is on the account that is owed the money. Varial must also be on testnet. Hana
          does not tell us its network, but your signature is only good on testnet.
        </li>
      </ul>
      <p>
        Someone has to send the transaction and pay its small network fee. A service of ours does,
        so you need no XLM. It cannot change what you signed. If it is busy, a throwaway testnet
        account sends it instead.
      </p>
    </section>
  </>,
);

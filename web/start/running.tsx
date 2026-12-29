import { type FormEvent, useCallback, useEffect, useState } from "react";
import { contractLink, txLink } from "../../src/lib/endpoints";
import type { Impact } from "../../src/lib/impact";
import { Alerts } from "../alerts";
import { Copy } from "../copy";
import { ImpactView } from "../impact";
import { Save } from "../save";
import { money, short } from "../tables";
import { toAnnouncement } from "./announce";
import type { Lead, Running as Opened } from "./tools";
import { type Doing, Progress, Who, type Work } from "./work";

type Send = (doing: Doing, who: Lead) => Promise<{ hash: string }>;

/** What a lead does with a repayment that exists. The address of this page is enough to come back. */
export function Running({
  work,
  contract,
  given,
}: {
  work: Work;
  contract: string;
  /** The table file, if this page has it already. */
  given?: string;
}) {
  const { run } = work;
  const [text, setText] = useState(given);
  const [opened, setOpened] = useState<Opened>();
  const [online, setOnline] = useState(false);
  const [tried, setTried] = useState(false);
  const busy = Boolean(work.busy);
  const locked = opened && opened.locksAt <= new Date();

  const read = useCallback(
    async (file?: string) => {
      const tools = await import("./tools");
      const shared = await tools.open(contract).catch((error: unknown) => {
        if (!file) throw error;
      });
      setOnline(Boolean(shared));
      setOpened(shared ?? (await tools.open(contract, file)));
    },
    [contract],
  );

  // Once, and after the page has finished creating it.
  useEffect(() => {
    if (busy || tried) return;
    setTried(true);
    run("Checking the contract and its table.", () => read(text));
  }, [busy, tried, run, read, text]);

  // A short notice period ends while the page is open.
  useEffect(() => {
    const left = Number(opened?.locksAt ?? 0) - Date.now();
    if (left <= 0) return;
    const timer = setTimeout(
      () => setOpened((now) => now && { ...now }),
      Math.min(left + 500, 3_600_000),
    );
    return () => clearTimeout(timer);
  }, [opened]);

  const share = (file: string) =>
    run("Putting the table online.", async ({ tools }) => {
      await tools.open(contract, file); // Refuses a file that is not this contract's.
      setText(file);
      await tools.share(contract, file);
      await read(file);
    });
  const send = (doing: string, done: string, work: Send) =>
    run(doing, async (tools) => {
      const { hash } = await work(tools, await tools.who());
      tools.say({ text: done, link: txLink(hash) });
    });

  return (
    <>
      <section>
        <h2>{opened?.table.name ?? "Your repayment"}</h2>
        <dl className="facts">
          <dt>Contract</dt>
          <dd>
            <a className="mono whole" href={contractLink(contract)}>
              {contract}
            </a>
          </dd>
          {opened && (
            <>
              <dt>State</dt>
              <dd aria-live="polite">
                {opened.cancelled
                  ? "Cancelled. Nothing will be paid."
                  : locked
                    ? "Locked. Deposits are open, and nobody can change the table."
                    : `People can object until ${opened.locksAt.toLocaleString()}. Deposits open after that.`}
              </dd>
              <dt>Lead</dt>
              <dd className="mono whole">{opened.lead}</dd>
            </>
          )}
        </dl>
        <p>Keep the address of this page. It is enough to come back here.</p>
        {opened && !opened.cancelled && !locked && online && (
          <Alerts address={opened.lead} label="Tell me on Telegram when someone objects" />
        )}
      </section>
      <Progress work={work} />

      {tried && !busy && !online && (
        <section>
          <h2>Put the table online</h2>
          <p>
            Without this file nobody can be paid, because every payment needs a proof made from it.
          </p>
          {text ? (
            <p className="buttons">
              <button type="button" onClick={() => share(text)}>
                Put it online
              </button>
              <Save
                name="table.json"
                type="application/json"
                text={text}
                label="Download the table"
              />
            </p>
          ) : (
            <p>
              <label htmlFor="again">The table file that this contract was given</label>
              <input
                id="again"
                type="file"
                accept=".json,application/json"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (file) share(await file.text());
                }}
              />
            </p>
          )}
        </section>
      )}

      {opened && !opened.cancelled && online && (
        <Links
          contract={contract}
          table={opened.table.text}
          name={opened.table.name}
          locksAt={opened.locksAt}
          locked={Boolean(locked)}
        />
      )}
      {opened && !opened.cancelled && !locked && (
        <Change
          key={opened.fileHash + opened.locksAt.getTime()}
          current={opened.table.text}
          work={work}
          cancel={async () => {
            const sent = await send("Cancelling it.", "Cancelled", ({ tools }, who) =>
              tools.cancel(contract, who, opened),
            );
            if (sent) await run("Reading it again.", () => read(text));
          }}
          replace={(file) =>
            run("Replacing the table.", async ({ tools, say, who }) => {
              const { hash } = await tools.replace(contract, await who(), opened, file);
              say({ text: "Replaced. The notice period starts again", link: txLink(hash) });
              setText(file);
              await tools.share(contract, file).catch(() => {});
              await read(file);
            })
          }
        />
      )}
      {opened && !opened.cancelled && locked && (
        <Money
          work={work}
          opened={opened}
          contract={contract}
          send={async (doing, done, work) => {
            if (await send(doing, done, work)) await run("Reading it again.", () => read(text));
          }}
        />
      )}
    </>
  );
}

function Links({
  contract,
  table,
  locked,
  name,
  locksAt,
}: Record<"contract" | "table" | "name", string> & { locked: boolean; locksAt: Date }) {
  const message = toAnnouncement({ name, contract, locksAt }, location.origin);
  const links = [
    ["To be paid, or to see what they are owed", `/claim/?contract=${contract}`],
    locked
      ? ["To see who is waiting, and send it to them", `/repayment/?contract=${contract}`]
      : ["To object before it locks", `/check/?do=object&contract=${contract}`],
  ] as const;
  return (
    <section>
      <h2>Tell the people who are owed</h2>
      <dl className="facts">
        {links.map(([what, path]) => (
          <div key={path}>
            <dt>{what}</dt>
            <dd>
              <a className="whole" href={path}>
                {location.origin + path}
              </a>
            </dd>
          </div>
        ))}
      </dl>
      <label htmlFor="message">A message you can send them</label>
      <p id="message-hint" className="hint">
        Copies of recovery sites are sent to people who lost money, so it says what this site never
        asks for. Change it after you paste it.
      </p>
      <textarea id="message" rows={12} readOnly value={message} aria-describedby="message-hint" />
      <p className="buttons">
        <Copy text={message} label="Copy the message" />
        <Save name="table.json" type="application/json" text={table} label="Download the table" />
      </p>
    </section>
  );
}

function Change({
  current,
  work,
  cancel,
  replace,
}: {
  work: Work;
  current: string;
  cancel: () => void;
  replace: (text: string) => void;
}) {
  const [sure, setSure] = useState(false);
  const [agrees, setAgrees] = useState(true);
  const [preview, setPreview] = useState<{ text: string; report: Impact }>();
  const busy = Boolean(work.busy);
  return (
    <section>
      <h2>If the table is wrong</h2>
      <p>
        Only the lead can act before the deadline. Objections do not pause the lock. If a dispute is
        unresolved, cancel before the deadline. Replacing a table restarts the notice period.
      </p>
      <Who work={work} legend="How do you sign as the lead?" />
      <p>
        <label htmlFor="other">Replace it with another table for the same assets</label>
        <input
          id="other"
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            setAgrees(true);
            setPreview(undefined);
            setSure(false);
            if (file)
              work.run("Comparing both versions before signing.", async ({ tools }) => {
                const text = await file.text();
                setPreview({ text, report: tools.previewReplacement(current, text) });
              });
          }}
        />
      </p>
      {preview && (
        <>
          <ImpactView report={preview.report} onCheck={setAgrees} />
          <p>
            Check the new file against the approved records. This comparison cannot decide which
            version is correct.
          </p>
          <button type="button" disabled={busy || !agrees} onClick={() => replace(preview.text)}>
            Replace the table and restart review
          </button>
        </>
      )}
      <p className="buttons">
        <button
          type="button"
          className="second"
          aria-disabled={busy}
          onClick={() => (sure ? !busy && cancel() : setSure(true))}
        >
          {sure ? "Yes, cancel it for good" : "Cancel the repayment"}
        </button>
      </p>
    </section>
  );
}

function Money({
  work,
  opened,
  contract,
  send,
}: {
  work: Work;
  opened: Opened;
  contract: string;
  send: (doing: string, done: string, work: Send) => void;
}) {
  const { assets } = opened.table;
  const [asset, setAsset] = useState(assets[0]?.asset ?? "");
  const [amount, setAmount] = useState("");
  const [xlm, setXlm] = useState("");
  const busy = Boolean(work.busy);
  const code = assets.find((one) => one.asset === asset)?.code;

  const deposit = (event: FormEvent) => {
    event.preventDefault();
    send(`Sending ${amount} ${code}.`, `Sent up to ${amount} ${code}`, ({ tools }, who) =>
      tools.deposit(contract, who, asset, amount),
    );
  };
  const topUp = (event: FormEvent) => {
    event.preventDefault();
    send(`Adding ${xlm} XLM.`, `Added ${xlm} XLM`, ({ tools }, who) =>
      tools.topUp(contract, who, xlm),
    );
  };
  return (
    <>
      <section>
        <h2>So far</h2>
        <table className="big">
          <caption className="hidden">What came back and what was paid</caption>
          <thead>
            <tr>
              <th scope="col">Asset</th>
              <th scope="col">Owed at the start</th>
              <th scope="col">Came back</th>
              <th scope="col">Paid out</th>
            </tr>
          </thead>
          <tbody>
            {assets.map(({ asset, code }, i) => (
              <tr key={asset}>
                <th scope="row">{code}</th>
                <td data-label="Owed at the start">{money(opened.pools[i]?.owed ?? 0n)}</td>
                <td data-label="Came back">{money(opened.pools[i]?.counted ?? 0n)}</td>
                <td data-label="Paid out">{money(opened.pools[i]?.delivered ?? 0n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Our service looks at the 20 repayments that were shared last every few minutes, and pays
          whoever can be paid. To send it now, open{" "}
          <a href={`/repayment/?contract=${contract}`}>who is waiting</a>.
        </p>
      </section>
      <form className="claim glass" onSubmit={deposit}>
        <Who work={work} legend="Whose money is it?" />
        <label htmlFor="asset">Asset</label>
        <select id="asset" value={asset} onChange={(event) => setAsset(event.target.value)}>
          {assets.map(({ asset, code }) => (
            <option key={asset} value={asset}>
              {asset === "native" ? code : `${code} from ${short(asset.split(":")[1] ?? "")}`}
            </option>
          ))}
        </select>
        <label htmlFor="amount">Amount that came back</label>
        <input
          id="amount"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          autoComplete="off"
          required
        />
        <button type="submit" aria-disabled={busy}>
          Deposit it
        </button>
      </form>
      <form className="claim glass" onSubmit={topUp}>
        <label htmlFor="xlm">XLM to help people open accounts and trustlines</label>
        <p id="xlm-hint" className="hint">
          {money(opened.budget)} XLM is there now. Today at most {money(opened.xlm)} would be used.
        </p>
        <input
          id="xlm"
          inputMode="decimal"
          value={xlm}
          onChange={(event) => setXlm(event.target.value)}
          autoComplete="off"
          aria-describedby="xlm-hint"
          required
        />
        <button type="submit" className="second" aria-disabled={busy}>
          Add the XLM
        </button>
      </form>
    </>
  );
}

import { useEffect, useState } from "react";
import testnetUrl from "../../deployments/testnet-table.json?url";
import unfinished from "../../deployments/unfinished.json";
import { contractLink, txLink } from "../../src/lib/endpoints";
import columns from "../art/columns.webp";
import { Copy } from "../copy";
import { fromJson, PEOPLE, type Published, TESTNET } from "../tables";
import { Intro, mount, ReadingStatus, useLive } from "../ui";
import { Open } from "./open";
import { Asset, Hash, Rule } from "./parts";

/** The real incident's table. The site works without the file, and only sends it when asked. */
const [COMET] = Object.values(
  import.meta.glob<string>("../../data/comet/table.json", {
    query: "?url",
    import: "default",
    eager: true,
  }),
);
/** Repayments that leads shared with the service. Without the service, nothing is shown. */
function Shared() {
  const [list, setList] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch("/api/repayments")
      .then((answer) => (answer.ok ? answer.json() : { repayments: [] }))
      .then(({ repayments, names }: { repayments: string[]; names?: Record<string, string> }) => {
        setList(repayments);
        setNames(names ?? {});
      })
      .catch(() => {});
  }, []);
  if (!list.length) return null;
  return (
    <section>
      <h2>Repayments that leads shared here</h2>
      <p>
        Each was made on the <a href="/start/">start page</a> or with the commands, on testnet. The
        same list is at <a href="/api/repayments">/api/repayments</a> for wallets and explorers.
        Each lead chose the name, and nobody checked it.
      </p>
      <ol className="plainlist">
        {list.map((contract) => (
          <li key={contract}>
            <a href={`/repayment/?contract=${contract}`}>{names[contract] ?? "A repayment"}</a>
            <small className="mono whole">{contract}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

const REPO = "https://github.com/LSUDOKO/second-round/blob/main";
function Testnet() {
  const [reading, retry] = useLive();
  const live = reading.state === "ready" ? reading.live : undefined;
  const { table, contract, transactions } = TESTNET;
  const locked = live && live.locksAt * 1000n <= BigInt(Date.now());
  return (
    <>
      <Intro title="The testnet repayment" art={columns}>
        <p>
          A finished run of the demo, with four throwaway accounts and MOCK, which is pretend money.
          The table below is the file the contract was created with.
        </p>
      </Intro>
      <ReadingStatus reading={reading} retry={retry} />
      <p>
        <a href={`/repayment/?contract=${contract}`}>
          See who is still waiting, and send them their money
        </a>
      </p>
      {table.assets.map((debts, i) => (
        <Asset key={debts.asset} table={table} debts={debts} pool={live?.pools[i]} names={PEOPLE} />
      ))}
      <Rule table={table} />
      <section>
        <h2>Check it yourself</h2>
        <dl className="facts">
          <dt>Contract</dt>
          <dd>
            <a className="mono whole" href={contractLink(contract)}>
              {contract}
            </a>{" "}
            <Copy text={contract} />
          </dd>
          <dt>State</dt>
          <dd>
            {!live
              ? "Not known"
              : live.cancelled
                ? "Cancelled"
                : locked
                  ? "Locked. The table can no longer change, and the lead has no power left."
                  : "In its notice period. The lead can still change the table."}
          </dd>
          <dt>Table hash (SHA-256)</dt>
          <dd>
            <Hash text={table.text} expected={live?.fileHash} />
          </dd>
          <dt>Table file</dt>
          <dd>
            <a href={testnetUrl} download="testnet-table.json">
              Download the table
            </a>
          </dd>
        </dl>
        <h3>Transactions</h3>
        <ol className="plainlist">
          {transactions.map(({ step, hash }) => (
            <li key={hash}>
              <a href={txLink(hash)}>{step}</a>
            </li>
          ))}
        </ol>
      </section>
      <Shared />
    </>
  );
}

function Comet({ url }: { url: string }) {
  const [table, setTable] = useState<Published | "failed">();
  useEffect(() => {
    fetch(url)
      .then((response) => response.text())
      .then(fromJson)
      .then(setTable, () => setTable("failed"));
  }, [url]);

  return (
    <>
      <Intro title="Comet, worked out as a second round" art={columns}>
        <p>
          What our rule would do for the real people hurt in the exploit of 25 August 2026, if more
          money came back.
        </p>
      </Intro>
      <p className="notice">
        <strong>This is a calculation on public data, not a repayment.</strong> Nobody can claim
        anything here. No money has moved, no contract exists for it, and we have no connection to
        the teams involved.
      </p>
      <p>
        On 25 August 2026 an attacker drained the BLND/USDC pool that Blend uses on Stellar. On 23
        October the team paid people back in part, from the funds it had by then. This is what our
        rule would do with money that came back later.
      </p>
      <p>
        <strong>
          113 of those payments could not be sent straight to the person, so each was left as a
          claimable balance. Two months later, 106 were still not collected.
        </strong>{" "}
        The payer can take an uncollected balance back 182 days after it was made. We counted them
        in <a href={`${REPO}/data/comet/payments.json`}>the payments read from the ledger</a> on 23
        December 2026 (UTC). <a href="/unclaimed/">See the ones still waiting now</a>.
      </p>
      <p>
        This table counts all 113 as paid. If the payer takes one back, it still counts as paid,
        unless the table is built again after that. Once a table is locked, nobody can correct it.
      </p>
      {!table && <p role="status">Loading the table.</p>}
      {table === "failed" && (
        <p role="alert" className="problem">
          The table did not load. Reload the page to try again.
        </p>
      )}
      {table && table !== "failed" && (
        <>
          {table.assets.map((debts) => (
            <Asset key={debts.asset} table={table} debts={debts} />
          ))}
          <Rule table={table}>
            <p>
              Here the first step moves very little. The only people that round missed were due less
              than 0.01 each.
            </p>
          </Rule>
          <section>
            <h2>Where the numbers come from</h2>
            <dl className="facts">
              <dt>Sources</dt>
              {table.sources.map((source) => (
                <dd key={source}>
                  {source.startsWith("https://") ? (
                    <a className="whole" href={source}>
                      {source}
                    </a>
                  ) : (
                    source
                  )}
                </dd>
              ))}
              <dt>Left out</dt>
              <dd>
                {table.excluded.length} entries that the source itself leaves out. Each is in the
                table file with its reason.
              </dd>
              <dt>Unclaimed payments</dt>
              <dd>
                A claimable balance from 23 October counts as paid, even if nobody has collected it
                yet.
              </dd>
              <dt>Table hash (SHA-256)</dt>
              <dd>
                <Hash text={table.text} />
              </dd>
              <dt>Files</dt>
              <dd>
                <a href={url} download="comet-table.json">
                  Download the table
                </a>{" "}
                or <a href={`${REPO}/data/comet/README.md`}>read how it was made</a>
              </dd>
            </dl>
          </section>
        </>
      )}
    </>
  );
}

const query = new URLSearchParams(location.search);
const contract = query.get("contract");
const comet = !contract && query.get("table") === "comet" ? COMET : undefined;

mount(
  "/repayment/",
  <>
    {COMET && (
      <nav className="tabs glass" aria-label="Tables">
        <a href="/repayment/" aria-current={comet || contract ? undefined : "page"}>
          Testnet repayment
        </a>
        <a
          href={`/repayment/?contract=${unfinished.contract}`}
          aria-current={contract === unfinished.contract ? "page" : undefined}
        >
          Unfinished repayment
        </a>
        <a href="/repayment/?table=comet" aria-current={comet ? "page" : undefined}>
          Comet calculation
        </a>
      </nav>
    )}
    {contract ? <Open contract={contract.trim()} /> : comet ? <Comet url={comet} /> : <Testnet />}
  </>,
);

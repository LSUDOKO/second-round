import { useLayoutEffect, useRef } from "react";
import { contractLink, txLink } from "../src/lib/endpoints";
import coin from "./art/coin.webp";
import columns from "./art/columns.webp";
import key from "./art/key.webp";
import lens from "./art/lens.webp";
import back from "./art/return.webp";
import tablet from "./art/tablet.webp";
import vault from "./art/vault.webp";
import { animate } from "./motion";
import { Now } from "./now";
import { Stage } from "./scene";
import { TESTNET } from "./tables";
import { mount } from "./ui";
import "./landing.css";

const REPO = "https://github.com/LSUDOKO/second-round/blob/main";

/** What the coin shows. These are the amounts of the published testnet repayment. */
const STORY = [
  [
    "An exploit breaks everything at once",
    "Ana, Ben, Cam and Dee are owed 100 each. In one transaction, all 400 is gone.",
  ],
  [
    "Some of it comes back, for some of them",
    "The team recovers 80 and pays it out. Ana and Ben get 40 each. Cam and Dee have no way to receive the token, so they get nothing.",
  ],
  [
    "The second round starts with the people who were skipped",
    "Another 80 comes back. Cam and Dee are brought level first, before anyone else is paid again.",
  ],
  [
    "Then everyone gets the same share",
    "The next 120 is split by what each person is still owed. That is 30 each, and nobody had to post a new list.",
  ],
  [
    "What is missing stays in plain sight",
    "120 has not come back. If it does, the same rule pays it out, because nobody can change the table any more.",
  ],
] as const;

const TOOLS = [
  [
    "/try/",
    "Try it",
    "Run a whole repayment on testnet from this page. You play Dee, who has no Stellar account.",
    coin,
  ],
  ["/claim/", "Claim", "Collect from any repayment with one signature.", key],
  [
    "/start/",
    "Start one",
    "Lead a repayment from your browser, with a practice table first.",
    tablet,
  ],
  ["/repayment/", "Repayment", "Follow the money, and see what more would pay.", columns],
  [
    "/return/",
    "Return",
    "Give each source its own address, or bring USDC from another chain.",
    back,
  ],
  ["/look-up/", "Look up", "See what an address is owed and what stops the rest.", tablet],
  [
    "/check/",
    "Check a table",
    "Compare it with its records, build one, or object before it locks.",
    lens,
  ],
  [
    "/unclaimed/",
    "Unclaimed",
    "Find money left for an address before the payer takes it back.",
    vault,
  ],
] as const;

const step = (words: string) =>
  txLink(TESTNET.transactions.find(({ step }) => step.startsWith(words))?.hash ?? "");

const RIVALS = [
  [
    "Merkl",
    "The closest. Live on Stellar, and it has paid a compensation list. Its operator posts a new list for each round, and people claim.",
    "you trust one operator for every round, or the debts are not final yet.",
  ],
  [
    "Claimable balances",
    "Built into Stellar. Each round is a new set, and people still have to collect them.",
    "there is one payment, or you want unclaimed money back.",
  ],
  [
    "OpenZeppelin's distributor",
    "Marks a row as claimed once, so it cannot pay in rounds.",
    "there is one payment to many people.",
  ],
  [
    "Stellar Disbursement Platform",
    "An organisation runs every payout.",
    "you need identity checks or cash pickup.",
  ],
] as const;

function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (root.current ? animate(root.current) : undefined), []);

  return (
    <div className="landing" ref={root}>
      <div className="tale">
        <Stage />
        <div className="words">
          <div className="opening">
            <h1>Stolen money comes back in pieces.</h1>
            <p>
              Second Round shares each piece with the people who are owed, on Stellar, and counts
              what they already got.
            </p>
            <p className="buttons">
              <a className="button" href="/try/">
                Run a repayment
              </a>
              <a className="button glass" href="/look-up/">
                Look up an address
              </a>
            </p>
          </div>
          {STORY.map(([title, text]) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
        </div>
      </div>

      <section className="real">
        <h2 className="metal">This already happened on Stellar.</h2>
        <div className="waiting" aria-hidden="true">
          {Array.from({ length: 113 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the dots never change
            <i key={i} className={i < 7 ? "collected" : undefined} />
          ))}
        </div>
        <div className="facing">
          <p>
            In August 2026 an attacker drained the Comet pool that Blend uses. In October the team
            paid people back in part. 113 of those payments could not be sent straight to the
            person.{" "}
            <strong>
              Two months later, 7 had been collected and 106 were still waiting. The payer can take
              them back after 182 days.
            </strong>
          </p>
          <dl className="figures">
            <div>
              <dt>Still owed to 570 people</dt>
              <dd>36.0M BLND</dd>
            </div>
            <div>
              <dt>Still owed to 488 people</dt>
              <dd>474.8K USDC</dd>
            </div>
          </dl>
        </div>
        <p className="hint">
          Counted from the ledger on 23 December 2026 (UTC).{" "}
          <a href="/repayment/?table=comet">See what a second round would pay each person</a>, or{" "}
          <a href={`${REPO}/data/comet/README.md`}>how we counted</a>. We have no connection to the
          teams involved.
        </p>
      </section>

      <Now />

      <section>
        <h2>How a repayment works</h2>
        <dl className="terms">
          <div>
            <dt>One table, published once</dt>
            <dd>
              The person leading the recovery lists who is owed what and what they already received.
              You are trusting them to get that list right. The contract cannot know if a row is
              missing or wrong, so <a href="/check/">anyone can check it against the records</a>.
            </dd>
          </div>
          <div>
            <dt>Time to read it</dt>
            <dd>
              A notice period runs before the contract takes deposits. Anyone can{" "}
              <a href="/check/?do=object">object in public</a>, and nobody can delete that. It is
              not a vote: only the lead can change the table, and each change starts the period
              again. After it ends, nobody can change it.
            </dd>
          </div>
          <div>
            <dt>Money is sent, not only offered</dt>
            <dd>
              Our service delivers what arrives, and anyone else can press the same button. Up to 60
              people are paid in one transaction. Whoever can receive the token does nothing.
            </dd>
          </div>
          <div>
            <dt>No account needed yet</dt>
            <dd>
              Someone with no Stellar account signs once. That opens the account and collects the
              money. The repayment carries a little XLM for the cost.
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h2>Eight things you can do here</h2>
        <ul className="tools">
          {TOOLS.map(([href, name, text, art]) => (
            <li key={href} className="tool glass">
              <img src={art} alt="" width="640" height="640" loading="lazy" />
              <h3>
                <a href={href}>{name}</a>
              </h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="proof">
        <h2>Do not take our word for it</h2>
        <ul>
          <li>
            <a href={contractLink(TESTNET.contract)}>The contract on testnet</a>
            <p>
              <code>bun run verify</code> compares its code with the source and reads the ledger to
              see who was paid.
            </p>
          </li>
          <li>
            <a href={step("Dee signed once")}>An account opened and paid with one signature</a>
            <p>Dee had no Stellar account before this transaction.</p>
          </li>
          <li>
            <a href={step("Paid everyone 120")}>Four people paid in one transaction</a>
            <p>None of them signed anything.</p>
          </li>
          <li>
            <a href={`${REPO}/deployments/comet-size.json`}>A run at the size of the real one</a>
            <p>570 throwaway accounts, repaid over two rounds of 10 transactions each.</p>
          </li>
          <li>
            <a href={`${REPO}/scripts/mutants.ts`}>The contract, broken in 16 ways on purpose</a>
            <p>
              <code>bun run mutants</code> does it again. The tests noticed all 16.
            </p>
          </li>
        </ul>
      </section>

      <section>
        <h2>When something else is the better choice</h2>
        <dl className="rivals">
          {RIVALS.map(([name, difference, better]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{difference}</dd>
              <dd>
                <span>Better when</span> {better}
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Second Round fits when the money comes back in parts, the debts are known, and people
          should not have to trust the team again each time.
        </p>
      </section>

      <section className="limits">
        <h2>What is real, and what is not</h2>
        <dl className="terms">
          <div>
            <dt>Real</dt>
            <dd>
              The contract, the testnet transactions, and the Comet payments read from the public
              ledger.
            </dd>
          </div>
          <div>
            <dt>Pretend</dt>
            <dd>
              The money. Every asset we send is called MOCK. The glass objects on this page are
              generated pictures.
            </dd>
          </div>
          <div>
            <dt>Not done</dt>
            <dd>
              No audit and no real money. No recovery team has agreed to use this.{" "}
              <a href={`${REPO}/docs/DESIGN.md#known-limits`}>Read every known limit</a>.
            </dd>
          </div>
        </dl>
      </section>

      <section className="last">
        <h2 className="metal">See it pay someone who has no account.</h2>
        <p>It takes about two minutes, and all of it is pretend money.</p>
        <p>
          <a className="button" href="/try/">
            Run a repayment
          </a>
        </p>
      </section>
    </div>
  );
}

mount("/", <Landing />);

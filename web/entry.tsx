import type { ReactNode } from "react";
import type { Account } from "../src/lib/receive";
import { standing } from "./standing";
import { type Debts, money, type Published } from "./tables";
import { Address, Bar } from "./ui";

type Props = {
  debts: Debts;
  index: number;
  network: Published["network"];
  /** What the contract says, or undefined if it could not be read. */
  now?: { counted: bigint; paid: bigint };
  account?: Account;
  /** Shown to someone who is due money but cannot receive it yet. */
  children?: ReactNode;
};

/** One debt of one person: the amounts, what stops the rest, and what to do next. */
export function Entry({ debts, index, network, now, account, children }: Props) {
  const row = debts.rows[index];
  if (!row) return null;
  const amount = (units: bigint) => `${money(units)} ${debts.code}`;
  const state = now && standing({ debts, row, ...now, account });
  return (
    <article>
      <Bar {...row} paid={now?.paid} due={state?.due} level={debts.level} />
      <dl className="figures">
        <div>
          <dt>Owed</dt>
          <dd>{amount(row.owed)}</dd>
        </div>
        <div>
          <dt>
            <span className="swatch before" /> Paid before
          </dt>
          <dd>{amount(row.prior)}</dd>
        </div>
        <div>
          <dt>
            <span className="swatch here" /> Paid here
          </dt>
          <dd>{now ? amount(now.paid) : "Not known"}</dd>
        </div>
        <div>
          <dt>
            <span className="swatch due" /> Due now
          </dt>
          <dd>{state ? amount(state.due) : "Not known"}</dd>
        </div>
      </dl>
      {row.claimant !== row.payTo && (
        <p>
          Paid to <Address id={row.payTo} network={network} /> for{" "}
          <Address id={row.claimant} network={network} />.
        </p>
      )}
      {state ? (
        <dl className="next">
          <dt>What stops the rest</dt>
          <dd>{state.reason}</dd>
          <dt>Next step</dt>
          <dd>
            {state.next} {state.state === "blocked" && children}
          </dd>
        </dl>
      ) : (
        <p className="problem">
          Testnet did not answer, so we cannot say what was paid here or what is due. Try again in a
          minute.
        </p>
      )}
    </article>
  );
}

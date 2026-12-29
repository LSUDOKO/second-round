import { type FormEvent, useRef, useState } from "react";
import { money, short } from "../tables";
import type { Reviewed } from "./tools";
import { Progress, Who, type Work } from "./work";

const PRACTICE = "30";
const USUAL = "259200";

/** Checks a table, and publishes it as a new contract. */
export function Begin({
  work,
  created,
}: {
  work: Work;
  created: (contract: string, text: string) => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<Reviewed>();
  const [review, setReview] = useState("");
  const [practice, setPractice] = useState(false);
  const [terms, setTerms] = useState({ returnTo: "", notice: USUAL, days: "180" });
  const set = (key: keyof typeof terms) => (event: { target: { value: string } }) =>
    setTerms({ ...terms, [key]: event.target.value });
  const busy = Boolean(work.busy);

  const choose = (text: () => Promise<string>) => {
    setReview("");
    setFound(undefined);
    setPractice(false);
    setTerms({ ...terms, notice: USUAL }); // Never the practice one, which locks in 30 seconds.
    work.run("Checking the table and every account in it.", async ({ tools }) =>
      setFound(await tools.review(await text())),
    );
  };
  const practise = () => {
    if (busy) return;
    if (upload.current) upload.current.value = "";
    setReview("");
    setFound(undefined);
    work.run("Making a table to practise with.", async ({ tools, who, say }) => {
      setFound(await tools.review(await tools.practise(await who(), say)));
      setPractice(true);
      setTerms({ ...terms, notice: PRACTICE });
    });
  };
  const create = (event: FormEvent) => {
    event.preventDefault();
    const text = found?.table.text;
    if (!text || busy || (!practice && (terms.notice === PRACTICE || review !== "ready"))) return;
    work.run("Creating the repayment. This takes about half a minute.", async (doing) => {
      const { tools, who, say } = doing;
      const contract = await tools.begin(await who(), text, terms, say);
      created(contract, text);
      // If this fails, the next view offers it again. The contract is never made twice.
      await tools.share(contract, text);
    });
  };

  return (
    <>
      <form className="claim glass" onSubmit={create}>
        <Who work={work} legend="How will you sign as the lead?" />
        <label htmlFor="table">Who is owed what</label>
        <p id="table-hint" className="hint">
          The <code>table.json</code> that <a href="/check/?do=build">Build a table</a> made from
          your records, for testnet. Or practise first with three made-up people.
        </p>
        <input
          id="table"
          ref={upload}
          type="file"
          accept=".json,application/json"
          disabled={busy}
          aria-describedby="table-hint"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) choose(() => file.text());
            else setFound(undefined);
          }}
        />
        <p className="buttons">
          <button type="button" className="second" aria-disabled={busy} onClick={practise}>
            Make a practice table
          </button>
        </p>
        {found && (
          <>
            <Table {...found} />
            <label htmlFor="notice">How long can people object?</label>
            <p id="notice-hint" className="hint">
              The table locks automatically, even if an objection is unanswered. Replace it to
              restart the clock or cancel before the deadline. After that, deposits open and nobody
              can correct it.
            </p>
            <select
              id="notice"
              value={terms.notice}
              onChange={set("notice")}
              aria-describedby="notice-hint"
            >
              {practice && <option value={PRACTICE}>30 seconds, only to practise</option>}
              <option value="86400">1 day</option>
              <option value={USUAL}>3 days</option>
              <option value="604800">7 days</option>
              <option value="1209600">14 days</option>
            </select>
            <label htmlFor="days">Days that XLM may help people open accounts</label>
            <input
              id="days"
              type="number"
              min="1"
              max="3650"
              value={terms.days}
              onChange={set("days")}
              required
            />
            <label htmlFor="return">Where money goes that nobody is owed</label>
            <input
              id="return"
              className="mono"
              value={terms.returnTo}
              onChange={set("returnTo")}
              placeholder="Your own address"
              autoComplete="off"
              spellCheck={false}
            />
            {!practice && (
              <>
                <label htmlFor="review">Before publishing this file</label>
                <p id="review-hint" className="hint">
                  <a href="/check/" target="_blank" rel="noreferrer">
                    Check it against your records in a new tab
                  </a>
                  . Review exclusions and keep the signing key available until the deadline.
                </p>
                <select
                  id="review"
                  required
                  value={review}
                  onChange={(event) => setReview(event.target.value)}
                  aria-describedby="review-hint"
                >
                  <option value="">Choose a review status</option>
                  <option value="ready">I checked the records and can respond to objections</option>
                </select>
              </>
            )}
            <button type="submit" aria-disabled={busy}>
              Create the repayment
            </button>
          </>
        )}
      </form>
      {!work.wallet && (
        <p>
          A throwaway key is gone when you close or reload this page. After that nobody can cancel
          the repayment or replace its table, and what is sent to its address is lost.
        </p>
      )}
      <Progress work={work} />
    </>
  );
}

function Table({ table, warnings, xlm }: Reviewed) {
  return (
    <section>
      <h2>{table.name}</h2>
      <table className="big">
        <caption className="hidden">What the table holds</caption>
        <thead>
          <tr>
            <th scope="col">Asset</th>
            <th scope="col">People</th>
            <th scope="col">Still owed</th>
          </tr>
        </thead>
        <tbody>
          {table.assets.map(({ asset, code, rows, owed }) => (
            <tr key={asset}>
              <th scope="row">
                {code}{" "}
                <small className="mono">
                  {asset.includes(":") && short(asset.split(":")[1] ?? "")}
                </small>
              </th>
              <td data-label="People">{rows.length}</td>
              <td data-label="Still owed">{money(owed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {warnings.length > 0 ? (
        <>
          <h3>Look at these first</h3>
          <ul className="problems">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <p>Opening what is missing takes at most {money(xlm)} XLM. You can add it later.</p>
        </>
      ) : (
        <p className="good">Every payment in it would arrive today.</p>
      )}
    </section>
  );
}

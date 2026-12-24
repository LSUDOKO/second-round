import { useEffect, useState } from "react";
import { fromUnits } from "../src/lib/amount";
import type { Transfer } from "../src/lib/history";

/** Offers a text that the page made as a file. */
export function Save({
  name,
  type,
  text,
  label,
}: Record<"name" | "type" | "text" | "label", string>) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([text], { type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [text, type]);
  return (
    <a className="button second" href={url} download={name}>
      {label}
    </a>
  );
}

/** The transfers as a spreadsheet. Times are in UTC. */
export const toCsv = (transfers: Transfer[]) =>
  [
    "time,asset,from,to,amount,transaction",
    ...transfers.map(({ at, asset, from, to, amount, hash }) =>
      [at, asset, from, to, fromUnits(amount), hash].join(),
    ),
    "",
  ].join("\n");

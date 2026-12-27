/**
 * What a lead can send to the people who are owed. Copies of recovery sites are sent to the same
 * people, so the message says what this site never asks for and how to recognise it.
 */
export function toAnnouncement(
  { name, contract, locksAt }: { name: string; contract: string; locksAt: Date },
  site: string,
  now = new Date(),
): string {
  const when = `${locksAt.toISOString().slice(0, 16).replace("T", " at ")} UTC`;
  const open = locksAt > now;
  return [
    `A repayment is ${open ? "being prepared" : "open"}: ${name}.`,
    "",
    `See what you are owed${open ? "" : " and collect it"}:`,
    `${site}/claim/?contract=${contract}`,
    "",
    ...(open
      ? [
          `Is the table wrong, or are you missing? Say so before ${when}. After that nobody can change it:`,
          `${site}/check/?do=object&contract=${contract}`,
        ]
      : [
          `The table locked on ${when}, and nobody can change it. See who is waiting:`,
          `${site}/repayment/?contract=${contract}`,
        ]),
    "",
    `You need no Stellar account and no XLM. Nobody will ask for your secret key or recovery phrase, here or by message. Check that the address in your browser begins with ${site}/ and that the contract is ${contract}.`,
  ].join("\n");
}

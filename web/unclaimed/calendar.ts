import type { Unclaimed } from "../../src/comet/unclaimed";
import { fromUnits } from "../../src/lib/amount";
import { SITE_URL } from "../../src/lib/endpoints";

const DAY = 86_400_000;
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, "");
const escaped = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");

/**
 * A calendar entry a week before the payer may take the money back, for someone who does not use
 * Telegram. It names no address, because a calendar is often shared.
 */
export function toCalendar(found: Unclaimed[], now = new Date()): string | undefined {
  const dates = found.flatMap((one) => one.takeBackFrom ?? []);
  if (!dates.length) return undefined;
  const last = new Date(Math.min(...dates.map(Number)));
  const day = new Date(Math.max(Number(last) - 7 * DAY, Number(now) + DAY));
  const amounts = found.map(({ amount, asset }) => `${fromUnits(amount)} ${asset.split(":")[0]}`);
  const text = [
    `${amounts.join(" and ")} from the Comet payout waits for you on Stellar.`,
    `The payer may take it back from ${last.toISOString().slice(0, 16).replace("T", " ")} UTC.`,
    `See what to do: ${SITE_URL}/unclaimed/`,
    "Nobody needs your secret key for this. If someone asks for it, it is a theft.",
  ].join("\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Second Round//Unclaimed//EN",
    "BEGIN:VEVENT",
    `UID:${found[0]?.id}@second-round`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${stamp(day).slice(0, 8)}`,
    "SUMMARY:Collect your Comet payout before the payer may take it back",
    `DESCRIPTION:${escaped(text)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Collect your Comet payout",
    "TRIGGER:PT9H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

import { expect, test } from "bun:test";
import { toCalendar } from "../../web/unclaimed/calendar";

const one = (takeBackFrom?: Date, amount = 27_893_590_319n) => ({
  id: "00aa",
  asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  to: "GPERSON",
  amount,
  takeBackFrom,
});

test("the reminder is a week before the first date, and names no address", () => {
  const now = new Date("2026-12-27T10:00:00Z");
  const first = new Date("2027-04-23T17:26:00Z");
  const text = toCalendar([one(new Date("2027-04-23T19:34:00Z"), 10_000_000n), one(first)], now);
  expect(text?.split("\r\n")).toEqual(
    expect.arrayContaining([
      "BEGIN:VCALENDAR",
      "UID:00aa@second-round",
      "DTSTAMP:20261227T100000Z",
      "DTSTART;VALUE=DATE:20270416",
      "END:VCALENDAR",
    ]),
  );
  expect(text).toContain("1 USDC and 2789.3590319 USDC from the Comet payout");
  expect(text).toContain("from 2027-04-23 17:26 UTC.\\nSee what to do");
  expect(text).toContain("secret key for this. If someone asks for it\\, it is a theft.");
  expect(text).not.toContain("GPERSON");
});

test("with less than a week left it is tomorrow, and without a date there is none", () => {
  const soon = toCalendar(
    [one(new Date("2027-04-23T17:26:00Z"))],
    new Date("2027-04-20T10:00:00Z"),
  );
  expect(soon).toContain("DTSTART;VALUE=DATE:20270421");
  expect(toCalendar([one()])).toBeUndefined();
  expect(toCalendar([])).toBeUndefined();
});

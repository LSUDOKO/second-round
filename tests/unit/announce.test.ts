import { expect, test } from "bun:test";
import { toAnnouncement } from "../../web/start/announce";

const contract = `C${"A".repeat(55)}`;
const site = "https://example.org";
const locksAt = new Date("2027-01-05T09:30:00Z");
const one = { name: "Comet, second round", contract, locksAt };

test("before the lock the message asks people to check the table", () => {
  const text = toAnnouncement(one, site, new Date("2027-01-01T00:00:00Z"));
  expect(text).toContain(`${site}/claim/?contract=${contract}`);
  expect(text).toContain(`${site}/check/?do=object&contract=${contract}`);
  expect(text).toContain("before 2027-01-05 at 09:30 UTC");
  expect(text).not.toContain("collect it");
});

test("after the lock it says how to collect, and never asks for a key", () => {
  const text = toAnnouncement(one, site, new Date("2027-02-01T00:00:00Z"));
  expect(text).toContain("and collect it");
  expect(text).toContain(`${site}/repayment/?contract=${contract}`);
  expect(text).not.toContain("do=object");
  expect(text).toContain("Nobody will ask for your secret key");
  expect(text).toContain(`begins with ${site}/`);
});

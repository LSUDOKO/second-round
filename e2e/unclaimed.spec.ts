import { readFile } from "node:fs/promises";
import { test as base } from "@playwright/test";
import { ASSETS, PAYER } from "../src/comet/incident";
import { ANA, BEN, expect, test } from "./testnet";

const waiting = (to: string, amount: string) => ({
  id: "0000000020b1c4b46973c26ddcf92fb7c13075206c382f0c243680673387d079d26b9dbd",
  asset: ASSETS.usdc.name,
  amount,
  claimants: [
    { destination: to, predicate: { unconditional: true as const } },
    { destination: PAYER, predicate: { not: { abs_before_epoch: "1808501203" } } },
  ],
});

test("an address finds its money without being sent anywhere", async ({ page, network }) => {
  network.unclaimed = [waiting(ANA, "2789.3590319")];
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url() + (request.postData() ?? "")));
  await page.goto("/unclaimed/");
  await expect(page.getByText("1, for 1 address")).toBeVisible();
  await expect(
    page.getByText("counts them as paid, even if the payer takes one back"),
  ).toBeVisible();

  await page.getByLabel("Your Stellar address").fill(ANA.toLowerCase());
  await page.getByRole("button", { name: "Find my money" }).click();
  await expect(page.locator("article")).toContainText("2,789.3590319 USDC");
  await expect(page.locator("article")).toContainText("April 23, 2027");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Put a reminder in my calendar" }).click(),
  ]);
  const calendar = await readFile(await file.path(), "utf8");
  expect(calendar).toContain("DTSTART;VALUE=DATE:20270416");
  expect(calendar).not.toContain(ANA);

  await page.getByLabel("Your Stellar address").fill(BEN);
  await page.getByRole("button", { name: "Find my money" }).click();
  await expect(page.getByText("Nothing from the Comet payout is waiting")).toBeVisible();
  expect(requests.filter((url) => url.includes(ANA) || url.includes(BEN))).toEqual([]);
  expect(requests.filter((url) => url.includes("stellar-sdk"))).toEqual([]);
});

test("alerts are offered with a link to the bot, if the service has one", async ({
  page,
  network,
}) => {
  network.unclaimed = [waiting(ANA, "1.0000000")];
  let bot: string | null = "a_bot";
  await page.route("**/api/alerts", (route) => route.fulfill({ json: { bot } }));
  const find = async () => {
    await page.goto("/unclaimed/");
    await page.getByLabel("Your Stellar address").fill(ANA);
    await page.getByRole("button", { name: "Find my money" }).click();
    await expect(page.locator("article")).toBeVisible();
  };
  await find();
  const link = page.getByRole("link", { name: "Tell me on Telegram when money waits" });
  await expect(link).toHaveAttribute("href", `https://t.me/a_bot?start=${ANA}`);
  await expect(page.getByText("Telegram sees both.")).toBeVisible();
  bot = null;
  await find();
  await expect(link).toHaveCount(0);
});

test("a network failure is not shown as nothing waiting", async ({ page, network }) => {
  network.down = true;
  await page.goto("/unclaimed/");
  await expect(page.getByText("The main network did not answer.")).toBeVisible();
  await expect(page.getByLabel("Your Stellar address")).toHaveCount(0);

  network.down = false;
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(page.getByLabel("Your Stellar address")).toBeVisible();
});

test("a secret key is refused and cleared", async ({ page }) => {
  await page.goto("/unclaimed/");
  await page.getByLabel("Your Stellar address").fill(`S${"A".repeat(55)}`);
  await page.getByRole("button", { name: "Find my money" }).click();
  await expect(page.getByText("That is a secret key")).toBeVisible();
  await expect(page.getByLabel("Your Stellar address")).toHaveValue("");
});

base("collecting MOCK on the real testnet @testnet", async ({ page }) => {
  base.setTimeout(180_000);
  await page.goto("/unclaimed/");
  await page.getByRole("button", { name: "Leave 25 MOCK for me" }).click();
  const sign = page.getByRole("button", { name: "Sign and collect 25 MOCK" });
  await sign.click({ timeout: 90_000 });
  await expect(page.locator(".story")).toContainText("Your address now holds 25 MOCK", {
    timeout: 90_000,
  });
  await expect(page.locator(".story a")).toHaveCount(2);
});

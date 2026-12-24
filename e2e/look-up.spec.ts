import { gzipSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { CAM, DEE, expect, test } from "./testnet";

const lookUp = async (page: Page, address: string) => {
  await page.getByLabel("Stellar address").fill(address);
  await page.getByRole("button", { name: "Look up" }).click();
};
const figure = (page: Page, name: string) =>
  page.locator("article div", { hasText: name }).getByRole("definition");

test("someone paid everything that has come back", async ({ page }) => {
  await page.goto("/look-up/");
  await page.getByRole("button", { name: /^Ana/ }).click();
  await expect(figure(page, "Owed")).toHaveText("100 MOCK");
  await expect(figure(page, "Paid before")).toHaveText("40 MOCK");
  await expect(figure(page, "Paid here")).toHaveText("30 MOCK");
  await expect(figure(page, "Due now")).toHaveText("0 MOCK");
  await expect(page.locator("article")).toContainText("The other 30 MOCK has not come back yet");
});

test("someone with no account is told what to do", async ({ page, network }) => {
  network.paid = [30, 30, 70, 0];
  delete network.accounts[DEE];
  await page.goto("/look-up/");
  await lookUp(page, ` ${DEE.toLowerCase()} `);
  await expect(figure(page, "Due now")).toHaveText("70 MOCK");
  await expect(page.locator("article")).toContainText("no account on Stellar yet");
  await expect(page.locator("article")).toContainText("signs once");
});

test("someone with no trustline is told what to do", async ({ page, network }) => {
  network.paid = [30, 30, 0, 70];
  network.accounts[CAM] = { balances: [{ balance: "10.0000000" }] };
  await page.goto("/look-up/");
  await lookUp(page, CAM);
  await expect(page.locator("article")).toContainText("no trustline for MOCK");
});

test("a failed read is never shown as zero", async ({ page, network }) => {
  network.down = true;
  await page.goto("/look-up/");
  await lookUp(page, DEE);
  await expect(figure(page, "Owed")).toHaveText("100 MOCK");
  await expect(figure(page, "Paid here")).toHaveText("Not known");
  await expect(figure(page, "Due now")).toHaveText("Not known");
  await expect(page.locator("article")).toContainText("Testnet did not answer");
});

test("mistakes in the address are explained", async ({ page }) => {
  await page.goto("/look-up/");
  const input = page.getByLabel("Stellar address");
  for (const [typed, answer] of [
    ["hello", "not a Stellar address"],
    [`G${"A".repeat(55)}`, "not in the testnet table"],
    [`M${"A".repeat(68)}`, "muxed address"],
  ] as const) {
    await lookUp(page, typed);
    await expect(page.locator("#problem")).toContainText(answer);
  }
  await lookUp(page, `S${"A".repeat(55)}`);
  await expect(page.locator("#problem")).toContainText("secret key");
  await expect(input).toHaveValue("");
});

test("a look up needs no Stellar SDK and under 100 kB of code", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text());
  });
  const size = async () =>
    (await Promise.all(scripts)).reduce((sum, code) => sum + gzipSync(code).length, 0);
  const hasSdk = async () =>
    (await Promise.all(scripts)).some((c) => c.includes("ed25519PublicKey"));

  await page.goto("/look-up/");
  await lookUp(page, DEE);
  await expect(figure(page, "Paid here")).toHaveText("70 MOCK");
  expect(await size()).toBeGreaterThan(10_000);
  expect(await size()).toBeLessThan(100_000);
  expect(await hasSdk()).toBe(false);

  // The same test does see the SDK on a page that loads it.
  await page.goto("/check/");
  await page.getByRole("button", { name: "Check a correct example" }).click();
  await expect(page.getByText("The table matches its records")).toBeVisible();
  expect(await hasSdk()).toBe(true);
});

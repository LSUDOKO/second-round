import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Waits for a button, or stops at once with the reason the page gives. */
async function waitFor(page: Page, name: string) {
  const button = page.getByRole("button", { name });
  const problem = page.getByRole("alert");
  await expect(button.or(problem).first()).toBeVisible({ timeout: 200_000 });
  expect(await problem.allTextContents()).toEqual([]);
  return button;
}

test("a whole repayment on the real testnet @testnet", async ({ page }) => {
  test.setTimeout(420_000);
  await page.goto("/try/");
  await page.getByRole("button", { name: "Start the repayment" }).click();
  const parts = page.getByRole("progressbar");
  await expect(page.getByRole("status")).toContainText("Part 1 of 5.", { timeout: 60_000 });
  await expect(parts).toHaveAttribute("value", "0");
  await (await waitFor(page, "Sign and collect 40 MOCK")).click();
  await waitFor(page, "Run it again");
  await expect(parts).toHaveAttribute("value", "5");

  await expect(page.locator(".people")).toContainText("Dee (you)70 of 100 MOCK");
  await expect(page.locator(".story")).toContainText("Refused: claiming twice");
  // Nine transactions and the contract.
  await expect(page.locator(".story a")).toHaveCount(10);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  console.log(await page.locator('.story a[href*="/contract/"]').getAttribute("href"));
});

test("a wallet that is not there is named, and nothing starts", async ({ page }) => {
  await page.goto("/try/");
  for (const name of ["Varial", "Hana"]) {
    await page.getByLabel(`With my ${name} wallet`).check();
    await page.getByRole("button", { name: /^Start/ }).click();
    await expect(page.getByRole("alert")).toContainText(`${name} is not available`);
  }
  // The wallets of Stellar Wallets Kit are in one list.
  await page.getByLabel("With another wallet").check();
  for (const name of ["Klever", "OneKey"]) {
    await page.getByLabel("Which wallet").selectOption(name);
    await page.getByRole("button", { name: /^Start/ }).click();
    await expect(page.getByRole("alert")).toContainText(`${name} is not available`);
  }
  await expect(page.locator(".story a")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

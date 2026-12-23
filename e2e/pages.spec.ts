import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "./testnet";

const PAGES = ["/", "/try/", "/claim/", "/repayment/", "/repayment/?table=comet", "/check/"];
/** Claims this project must not make, and a dash that its plain style avoids. */
const BANNED = /trustless|production-ready|\bsecure\b|\bfair\b|endorse|\u2014/i;

for (const path of PAGES) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} in ${colorScheme}: warning, words and accessibility`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      if (path === "/") {
        await page.getByRole("button", { name: /^Dee/ }).click();
        await expect(page.getByText("Next step")).toBeVisible();
      }
      if (path === "/check/") {
        await page.getByRole("button", { name: "Check an example with mistakes" }).click();
        await expect(page.locator(".problems")).toBeVisible();
      }
      if (path === "/repayment/") await expect(page.getByText("Matches the hash")).toBeVisible();

      await expect(page.getByText("Unaudited hackathon software, testnet only")).toBeInViewport();
      expect(await page.locator("body").innerText()).not.toMatch(BANNED);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, impact, nodes }) => [id, impact, nodes[0]?.html])).toEqual([]);
    });
  }

  test(`${path} fits 360 pixels`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}

test("the keyboard reaches a result", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Stellar address")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Stellar address")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("article")).toContainText("What stops the rest");
});

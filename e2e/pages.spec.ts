import { existsSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "./testnet";

const PAGES = [
  "/",
  "/look-up/",
  "/try/",
  "/start/",
  "/claim/",
  "/repayment/",
  "/repayment/?table=comet",
  "/check/",
  "/unclaimed/",
  "/return/",
  "/check/?do=build",
  "/check/?do=object",
];
/** Claims this project must not make, and a dash that its plain style avoids. */
const BANNED = /trustless|production-ready|\bsecure\b|\bfair\b|endorse|\u2014/i;

for (const path of PAGES) {
  // Still pictures, so that no text is measured while it fades in.
  test(`${path}: words and accessibility`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    if (path === "/look-up/") {
      await page.getByRole("button", { name: /^Dee/ }).click();
      await expect(page.getByText("Next step")).toBeVisible();
    }
    if (path === "/check/") {
      await page.getByRole("button", { name: "Check an example with mistakes" }).click();
      await expect(page.locator(".problems")).toBeVisible();
    }
    if (path === "/repayment/") await expect(page.getByText("Matches the hash")).toBeVisible();

    await expect(page.getByText("It has no independent audit")).toBeVisible();
    expect(await page.locator("body").innerText()).not.toMatch(BANNED);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, impact, nodes }) => [id, impact, nodes[0]?.html])).toEqual([]);
  });

  test(`${path} fits 360 pixels`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}

test("the keyboard reaches a result", async ({ page }) => {
  await page.goto("/look-up/");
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

test("a page prints black on white, without what only works on a screen", async ({ page }) => {
  await page.goto("/repayment/");
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Pages" })).toBeHidden();
  await expect(page.getByLabel("What if this much more MOCK comes back?")).toBeHidden();
  const colours = await page.evaluate(() => {
    const { backgroundColor, color } = getComputedStyle(document.body);
    return [backgroundColor, color];
  });
  expect(colours).toEqual(["rgb(255, 255, 255)", "rgb(0, 0, 0)"]);
  await expect(page.locator("tbody tr").first()).toContainText("40.00");
});

test("the foot of a page leads to the paper, the design and the limits", async ({ page }) => {
  await page.goto("/claim/");
  const about = page.getByRole("navigation", { name: "About this project" });
  await expect(about.getByRole("link")).toHaveText([
    "Source code",
    "White paper",
    "How it is built",
    "Security and its limits",
    "Shared repayments as JSON",
  ]);
  for (const file of ["docs/whitepaper.pdf", "docs/DESIGN.md", "SECURITY.md"]) {
    expect(existsSync(file), file).toBe(true);
    await expect(about.locator(`a[href$="/blob/main/${file}"]`)).toHaveCount(1);
  }
});

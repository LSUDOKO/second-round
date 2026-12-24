import type { Page } from "@playwright/test";
import { expect, test } from "./testnet";

/** Where the coin stands: the money counted, and the pieces that are in their place. */
const coin = (page: Page) =>
  page.evaluate(() => ({
    back: document.querySelector(".count")?.textContent,
    // A piece in its place is not turned, moved or faded.
    whole: [...document.querySelectorAll<HTMLElement>(".shard")].filter(
      (piece) => getComputedStyle(piece).opacity === "1",
    ).length,
  }));

/** Scrolls until the words of a step are where the coin is finished with them. */
async function step(page: Page, title: string) {
  await page.evaluate((title) => {
    const words = [...document.querySelectorAll<HTMLElement>(".words > *")];
    const wanted = words.find((one) => one.textContent?.startsWith(title));
    scrollTo(0, (wanted?.offsetTop ?? 0) - (words[0]?.offsetTop ?? 0));
  }, title);
}

for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test(`the coin follows the story at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const pieces = await page.locator(".shard").count();
    for (const [title, back] of [
      ["An exploit", "0"],
      ["Some of it", "80"],
      ["The second round", "160"],
      ["Then everyone", "280"],
      ["What is missing", "280"],
    ] as const) {
      await step(page, title);
      await expect.poll(async () => (await coin(page)).back).toBe(back);
      await expect(page.getByRole("heading", { name: title })).toBeInViewport();
    }
    // Something is still missing at the end, and the coin does not pretend otherwise.
    const { whole } = await coin(page);
    expect(whole).toBeGreaterThan(0);
    expect(whole).toBeLessThan(pieces);
  });
}

test("without motion the page shows the last picture at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".count")).toHaveText("280");
  await expect(page.locator(".tally")).toHaveCSS("opacity", "1");
});

test("nothing stays hidden on the way down", async ({ page }) => {
  await page.goto("/");
  const headings = page.locator("main :is(h1, h2, h3)");
  for (const heading of await headings.all()) {
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
    await expect
      .poll(() =>
        heading.evaluate((element) => {
          let seen = 1;
          for (let up: Element | null = element; up; up = up.parentElement) {
            seen *= Number(getComputedStyle(up).opacity);
          }
          return seen;
        }),
      )
      .toBe(1);
  }
});

test("the live numbers come from the contract", async ({ page, network }) => {
  network.paid = [30, 30, 70, 0];
  await page.goto("/");
  const dee = page.locator("#live .people li").nth(3);
  await expect(dee).toContainText("0 of 100 MOCK");
  await expect(page.locator("#live .people li").nth(2)).toContainText("70 of 100 MOCK");
});

test("the first page needs no Stellar SDK", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text());
  });
  await page.goto("/");
  await expect(page.getByText("Read from the contract")).toBeAttached();
  const code = await Promise.all(scripts);
  expect(code.length).toBeGreaterThan(0);
  expect(code.some((text) => text.includes("ed25519PublicKey"))).toBe(false);
});

test("the menu opens on a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Claim" });
  await expect(link).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await link.click();
  await expect(page).toHaveURL(/claim/);
});

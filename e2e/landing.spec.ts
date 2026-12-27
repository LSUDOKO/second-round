import type { Page } from "@playwright/test";
import { SPAN } from "../web/coin";
import { shatter } from "../web/shards";
import { expect, test } from "./testnet";

const SHARDS = shatter();

const count = (page: Page) => page.locator(".count");

/** The share of each part of the coin that is in its place, read from the pixels drawn. */
const filled = (page: Page) =>
  page.locator(".pieces").evaluate(
    (element, { shards, span }) => {
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext("2d");
      return [0, 1, 2, 3].map((part) => {
        const mine = shards.filter((shard) => shard.part === part);
        const solid = mine.filter(({ centre }) => {
          const [x, y] = centre.map((at) => canvas.width / 2 + ((at - 0.5) * canvas.width) / span);
          return (context?.getImageData(x ?? 0, y ?? 0, 1, 1).data[3] ?? 0) > 200;
        });
        return Math.round((solid.length / mine.length) * 10) / 10;
      });
    },
    { shards: SHARDS.map(({ part, centre }) => ({ part, centre: [...centre] })), span: SPAN },
  );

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
    for (const [title, back, parts] of [
      ["An exploit", "0", [0, 0, 0, 0]],
      ["Some of it", "80", [1, 0, 0, 0]],
      ["The second round", "160", [1, 1, 0, 0]],
      ["Then everyone", "280", [1, 1, 1, 0]],
      ["What is missing", "280", [1, 1, 1, 0]],
    ] as const) {
      await step(page, title);
      // The number counts up with the scroll, and a busy machine has taken more than 5 seconds.
      await expect(count(page)).toHaveText(back, { timeout: 20_000 });
      await expect.poll(() => filled(page)).toEqual(parts);
      await expect(page.getByRole("heading", { name: title })).toBeInViewport();
    }
  });
}

test("without motion the page shows the last picture at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(count(page)).toHaveText("280");
  await expect.poll(() => filled(page)).toEqual([1, 1, 1, 0]);
  await expect(page.locator(".tally")).toHaveCSS("opacity", "1");
});

test("nothing stays hidden on the way down", async ({ page, browserName }) => {
  test.slow(browserName === "webkit", "Without a graphics card, WebKit draws the coin slowly");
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
  const link = page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Claim", exact: true });
  await expect(link).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await link.click();
  await expect(page).toHaveURL(/claim/);
});

import { expect, type Page, test } from "@playwright/test";

const ADDRESS = "GD2ZCCXUHGEH264NNSUN4YMWXNC3KEGO774N3BPY2PKI5H5YBPICSZLB";
const MONITORED = "http://localhost:4181";

/** Collects every request that leaves the site, and answers for the other side. */
async function outside(page: Page) {
  const sent: { url: string; body: string }[] = [];
  await page.route(/^https:/, (route) => {
    sent.push({ url: route.request().url(), body: route.request().postData() ?? "" });
    return route.abort();
  });
  return sent;
}

const bug = (page: Page) =>
  page.evaluate((address) => {
    setTimeout(() => {
      throw new Error(`a bug for ${address}`);
    });
  }, ADDRESS);

test("a bug is reported once, without the address", async ({ page }) => {
  const sent = await outside(page);
  await page.goto(`${MONITORED}/check/?for=${ADDRESS}`);
  expect(sent).toEqual([]);
  await bug(page);
  await expect.poll(() => sent.length).toBe(1);
  await page.waitForTimeout(1000);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.url).toContain("sentry.invalid");
  expect(sent[0]?.body).toContain("a bug for [redacted]");
  expect(sent[0]?.body).not.toContain(ADDRESS.slice(0, 20));
  // With no place in the report, Sentry would add the visitor's city.
  expect(sent[0]?.body).toContain('"geo":{"region":"not recorded"}');
});

test("an expected failure is explained and not reported", async ({ page }) => {
  const sent = await outside(page);
  await page.goto(`${MONITORED}/try/`);
  await page.getByRole("button", { name: "Start the repayment" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(sent.filter(({ url }) => url.includes("sentry"))).toEqual([]);
});

test("nothing is reported from a build without a DSN", async ({ page }) => {
  const sent = await outside(page);
  await page.goto("/check/");
  await bug(page);
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);
});

test("a page that crashes says so, and reports it", async ({ page }) => {
  const sent = await outside(page);
  await page.addInitScript(() => {
    // The page's own code must fail: WebKit hides the text of an error from a test's script.
    Object.defineProperty(Intl.NumberFormat.prototype, "format", { value: undefined });
  });
  await page.goto(`${MONITORED}/repayment/`);
  await expect(page.getByText("This page failed. Reload it to try again.")).toBeVisible();
  await expect.poll(() => sent.map(({ body }) => body).join()).toContain("is not a function");
});

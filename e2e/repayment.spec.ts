import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import unfinished from "../deployments/unfinished.json";
import { expect, test } from "./testnet";

const wouldGet = (page: Page) => page.locator("tbody td:last-child").allTextContents();

test("the table and its hash match the contract", async ({ page }) => {
  await page.goto("/repayment/");
  await expect(page.getByText("Matches the hash stored in the contract")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.locator("tbody tr").first()).toContainText("40.00");
  await expect(page.getByText(/^Locked\./)).toBeVisible();

  // The same rows as a file, with every decimal.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download the 4 rows as a spreadsheet" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("MOCK-rows.csv");
  const lines = (await readFile(await download.path(), "utf8")).split("\n");
  expect(lines[0]).toBe("claimant,pay_to,owed,paid_before,paid_here,due_now");
  expect(lines[1]).toMatch(/^G[A-Z2-7]{55},G[A-Z2-7]{55},100,40,30,0$/);
  expect(lines).toHaveLength(6);
});

test("the contract address can be copied", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chrome lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/repayment/");
  await page.getByRole("button", { name: "Copy it" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^C[A-Z2-7]{55}$/);
});

test("what if more comes back", async ({ page, network }) => {
  await page.goto("/repayment/");
  await expect(page.getByText("Read from the contract")).toBeVisible();
  const input = page.getByLabel("What if this much more MOCK comes back?");
  await input.fill("60");
  expect(await wouldGet(page)).toEqual(["15.00", "15.00", "15.00", "15.00"]);
  await input.fill("5000");
  expect(await wouldGet(page)).toEqual(["30.00", "30.00", "30.00", "30.00"]);
  await expect(page.getByText("Only 120 MOCK is still owed")).toBeVisible();
  await input.fill("ten");
  await expect(page.getByText("Type an amount")).toBeVisible();

  // From the start, 100 MOCK brings Cam and Dee level with 40 each and shares the other 20.
  network.counted = 0;
  network.paid = [0, 0, 0, 0];
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("0.00");
  await input.fill("100");
  await expect.poll(() => wouldGet(page)).toEqual(["5.00", "5.00", "45.00", "45.00"]);
});

test("a contract that does not run our code is not shown as a repayment", async ({ page }) => {
  // The stand-in network has no contracts at all.
  await page.goto(`/repayment/?contract=${unfinished.contract}`);
  await expect(page.getByText("does not run the Second Round code")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Send it/ })).toHaveCount(0);
});

test("the Comet table is marked as a calculation", async ({ page }) => {
  test.skip(!existsSync("data/comet/table.json"), "data/comet is not here");
  const loaded: string[] = [];
  page.on("request", (request) => loaded.push(request.url()));
  const tables = () => loaded.filter((url) => /table-.*\.json$/.test(url)).length;

  await page.goto("/repayment/");
  await expect(page.getByText("Read from the contract")).toBeVisible();
  expect(tables()).toBe(0);

  await page.getByRole("link", { name: "Comet calculation" }).click();
  await expect(
    page.getByText("This is a calculation on public data, not a repayment."),
  ).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Paid here" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "BLND" })).toBeVisible();
  expect(tables()).toBe(1);
  const blnd = page.locator("section", { has: page.getByRole("heading", { name: "BLND" }) });
  await expect(blnd.locator("tbody tr")).toHaveCount(10);
  await blnd.getByRole("button", { name: "Show all 570 rows" }).click();
  await expect(blnd.locator("tbody tr")).toHaveCount(570);
  await blnd.getByRole("textbox", { name: "Find an address" }).fill("ga2cr3");
  await expect(blnd.locator("tbody tr")).toHaveCount(1);
});

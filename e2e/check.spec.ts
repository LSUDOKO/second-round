import { readFile } from "node:fs/promises";
import { expect, test } from "./testnet";

test("the examples show a pass and a fail", async ({ page }) => {
  await page.goto("/check/");
  await page.getByRole("button", { name: "Check a correct example" }).click();
  await expect(page.getByRole("heading", { name: "The table matches its records" })).toBeVisible();

  await page.getByRole("button", { name: "Check an example with mistakes" }).click();
  await expect(page.getByRole("heading", { name: "4 problems found" })).toBeVisible();
  await expect(page.locator(".problems")).toContainText("is owed money but is missing");
  await expect(page.locator(".problems")).toContainText("is paid at a different address");
});

test("a replaced table shows whose line changed", async ({ page }) => {
  await page.goto("/check/");
  await page.getByRole("button", { name: "Compare an example" }).click();
  await expect(page.getByRole("heading", { name: "2 lines changed" })).toBeVisible();
  await expect(page.getByText(/is owed \d+ before and \d+ now/)).toBeVisible();
  await expect(page.getByText(/was removed, and was owed/)).toBeVisible();
  const same = "deployments/testnet-table.json";
  await page.getByLabel("The older table").setInputFiles(same);
  await page.getByLabel("The newer table").setInputFiles(same);
  await expect(page.getByRole("heading", { name: "No person's line changed" })).toBeVisible();
});

test("a visitor's own files", async ({ page }) => {
  await page.goto("/check/");
  const table = page.getByLabel("The published table");
  const source = page.getByLabel("The records behind it");
  await table.setInputFiles("deployments/testnet-table.json");
  await source.setInputFiles("examples/debts.csv");
  await expect(page.locator(".problems")).toContainText("is not in the source");

  await table.setInputFiles("examples/debts.csv");
  await expect(page.getByText("Did you swap the two files?")).toBeVisible();
  await table.setInputFiles({
    name: "null.json",
    mimeType: "text/plain",
    buffer: Buffer.from("null"),
  });
  await expect(page.getByText("not a Second Round table file")).toBeVisible();
});

test("a table can match its records and still not be payable", async ({ page, network }) => {
  await page.goto("/check/");
  await page.getByRole("button", { name: "Check the real Comet table" }).click();
  await expect(page.getByRole("heading", { name: "The table matches its records" })).toBeVisible();

  network.down = true;
  await page.getByRole("button", { name: "Read the accounts" }).click();
  await expect(page.getByText("busy")).toBeVisible();

  // Nobody has an account here, so only the payments to contracts would arrive.
  network.down = false;
  await page.getByRole("button", { name: "Read the accounts" }).click();
  await expect(page.locator(".figures")).toContainText("Would arrive now9 of 1058");
  await expect(page.locator(".problems").last()).toContainText("there is no account");
});

test("a rehearsal is available only for reconciled records", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/check/");
  await page.getByRole("button", { name: "Check the real Comet table" }).click();
  await page.getByText(/BLND · 35989916/).click();
  await expect(page.getByText("8997479.0536411")).toBeVisible();
  await expect(page.getByText("17994958.1073776").last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  const link = page.getByRole("link", { name: "Download the rehearsal report" });
  await expect(link).toHaveAttribute("href", /^blob:/);
  const pending = page.waitForEvent("download");
  await link.click();
  const data = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  expect(data.assets[1].rounds[2].remainingDebt).toBe("0");
  expect(data.exclusionsToReview).toBe(53);
  await page.getByRole("button", { name: "Check an example with mistakes" }).click();
  await expect(page.getByText("4 problems found")).toBeVisible();
  await expect(link).toHaveCount(0);
});

test("uploaded tables require review and cannot use the practice deadline", async ({ page }) => {
  await page.goto("/start/");
  await page.getByLabel("Who is owed what").setInputFiles("deployments/testnet-table.json");
  const notice = page.getByLabel("How long can people object?");
  await expect(notice).toHaveValue("259200");
  await expect(notice.locator('option[value="30"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Create the repayment" }).click();
  await expect(page.locator("#review:invalid")).toHaveCount(1);
  await page.getByLabel("Before publishing this file").selectOption("ready");
  await expect(page.locator("#review:valid")).toHaveCount(1);
  await page.getByLabel("Who is owed what").setInputFiles({
    name: "revised.json",
    mimeType: "application/json",
    buffer: await readFile("deployments/testnet-table.json"),
  });
  await expect(page.locator("#review:invalid")).toHaveCount(1);
});

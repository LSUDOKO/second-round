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

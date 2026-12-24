import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import open from "../deployments/open.json";

test("each sender gets its own address of the repayment", async ({ page }) => {
  await page.goto("/return/");
  const make = page.getByRole("button", { name: "Make the address" });
  await make.click();
  await expect(page.getByText("Say who the money comes from.")).toBeVisible();

  await page.getByLabel("Who is sending the money back?").fill("My exchange");
  await make.click();
  await expect(page.getByText(/^WCMWSR3GS6G7SNXFCR4B42/)).toBeVisible();

  await page.getByLabel("Repayment contract").fill("GABC");
  await make.click();
  await expect(page.getByText('"GABC" is not a contract address')).toBeVisible();
});

test("money sent to a marked address reaches people, with a receipt @testnet", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/return/");
  await expect(page.getByLabel("Repayment contract")).toHaveValue(open.contract);
  await page.getByLabel("Who is sending the money back?").fill("My exchange");
  await page.getByRole("button", { name: "Make the address" }).click();
  await page.getByRole("button", { name: "Send 100 test XLM to it" }).click();
  await expect(page.getByText("It raised the share of 5 people")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText("This is the number for the name above")).toBeVisible();
  const amounts = page.getByRole("table", { name: "Whose share this money raised" });
  await expect(amounts.getByRole("cell")).toHaveText(["50", "30", "15", "4", "1"]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
});

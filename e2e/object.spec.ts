import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("someone who is missing from a table objects before it locks @testnet", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/check/?do=object");
  await page.getByRole("button", { name: "Read the objections" }).click();
  await expect(page.getByText(/Yes, until/)).toBeVisible({ timeout: 60_000 });

  const text = `I am missing from this table (${Date.now()})`;
  const box = page.getByLabel("What is wrong with the table?");
  await box.fill("é".repeat(251));
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await box.fill(text);
  await page.getByRole("button", { name: "Object with a test account" }).click();
  const mine = page.getByRole("listitem").filter({ hasText: text });
  await expect(mine).toBeVisible({ timeout: 90_000 });
  await expect(mine).toContainText("Not in the table");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);

  await mine.getByRole("button", { name: "Withdraw it" }).click();
  await expect(mine).toContainText("Withdrawn", { timeout: 60_000 });
});

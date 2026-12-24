import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import unfinished from "../deployments/unfinished.json";

test("a repayment opens by its address, says who is waiting and passes the audit @testnet", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/repayment/?contract=${unfinished.contract}`);
  await expect(page.getByRole("heading", { name: /could not be paid/ })).toBeVisible({
    timeout: 60_000,
  });
  const waiting = page.getByRole("table", { name: "Who could not be paid" });
  for (const why of ["has frozen", "limit for MOCK is too low", "no trustline", "no account"]) {
    await expect(waiting.getByText(why).first()).toBeVisible();
  }
  await expect(page.getByText("Matches the hash stored in the contract")).toBeVisible();

  await page.getByRole("button", { name: "Run the audit" }).click();
  await expect(page.getByText("Everything matches.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("250 to send, 250 held")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
});

import { AxeBuilder } from "@axe-core/playwright";
import { test as live } from "@playwright/test";
import { expect, test } from "./testnet";

const MOCK = "MOCK:GDEMRSGIZDEMRSGIZDEMRSGIZDEMRSGIZDEMRSGIZDEMRSGIZDEMRQIQ";
const [ISSUER] = MOCK.split(":").slice(1);
const PAYER = "GCGWLP2YIOBV2RISNXBAXPD4E7QNQB2IOEHUFWICAQA2RLBTIKTUJXXD";
const ANA = "GAXD2IPDTQWEBJFFBFJTCL2NASYDNB3QHVX5V7Y3VNJSHW2VN2LM3NHB";
const BEN = "GCRMA7EAI5RMUOGJUURQMXZP7MOV7XFJLM2XC77XNIWMLQRAWPPZ2UDM";
const CAM = "GBZGKCADQCYPPU6PWGUFSUPJ4KYG3VZZ2U6VQNY7ZFAYGOBCFKU72H5R";

test("the ledger fills in what was already paid", async ({ page, network }) => {
  const paid = (id: string, day: string, to: string, amount: string) => ({
    id,
    type: "payment",
    created_at: `${day}T12:00:00Z`,
    source_account: PAYER,
    from: PAYER,
    to,
    amount,
    asset_type: "credit_alphanum4",
    asset_code: "MOCK",
    asset_issuer: ISSUER,
  });
  network.operations = [
    paid("4", "2026-11-02", BEN, "9.0000000"),
    paid("3", "2026-11-01", CAM, "7.0000000"),
    paid("2", "2026-11-01", ANA, "40.0000000"),
    paid("1", "2026-10-30", ANA, "9.0000000"),
  ];
  await page.goto("/check/?do=build");
  await page.getByLabel("Name of the incident").fill("Test");
  await page.getByLabel("Where the list of debts comes from").fill("https://example.com");
  const owed = page.getByRole("textbox", { name: "Who is owed what" });
  await owed.fill(`asset,claimant,pay_to,owed\n${MOCK},${ANA},,ten`);
  const build = page.getByRole("button", { name: "Build the table" });
  await build.click();
  await expect(page.locator(".problem")).toContainText("Line 2");

  await owed.fill(`asset,claimant,pay_to,owed\n${MOCK},${ANA},,100\n${MOCK},${BEN},,100`);
  await page.getByLabel("Accounts that already paid some of it").fill(PAYER);
  await page.getByLabel("First day").fill("2026-11-01");
  await page.getByLabel("Last day").fill("2026-11-01");
  await build.click();
  await expect(page.getByRole("heading", { name: "The table is ready" })).toBeVisible();
  const cells = page.getByRole("table", { name: "What the table holds" }).getByRole("cell");
  await expect(cells).toHaveText(["2", "160", "40", "40%"]);
  await expect(page.locator(".problems")).toContainText(`not on the list, such as ${CAM}`);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download the records" }).click();
  const records = await (await download).createReadStream();
  expect(Buffer.concat(await records.toArray()).toString()).toContain(`${ANA},${ANA},100,40`);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
});

live("the real Comet table can be rebuilt from the ledger @testnet", async ({ page }) => {
  live.setTimeout(150_000);
  await page.goto("/check/?do=build");
  await page.getByRole("button", { name: "Fill in the Comet incident" }).click();
  await expect(page.getByLabel("Accounts that already paid some of it")).toHaveValue(PAYER);
  await page.getByRole("button", { name: "Build the table" }).click();
  await expect(page.getByText("Every row is the same")).toBeVisible({ timeout: 90_000 });
});

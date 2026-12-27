import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";
import { server } from "../src/lib/network";
import { signWith } from "../src/lib/story";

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

test("someone objects with Hana, after saying no the first time @testnet", async ({ page }) => {
  test.setTimeout(180_000);
  // Answers the page the way the Hana extension does.
  const key = Keypair.random();
  await server.fundAddress(key.publicKey());
  let asked = 0;
  await page.exposeFunction("signEntry", async (entry: string) => {
    if (++asked === 1) throw new Error("User declined");
    return (await signWith(key)(entry)).signedAuthEntry;
  });
  await page.addInitScript((publicKey) => {
    const { signEntry } = window as unknown as { signEntry: (xdr: string) => Promise<string> };
    const stellar = {
      getPublicKey: async () => publicKey,
      signAuthEntry: ({ xdr }: { xdr: string }) => signEntry(xdr),
    };
    Object.assign(window, { hanaWallet: { stellar } });
  }, key.publicKey());

  await page.goto("/check/?do=object");
  await page.getByRole("button", { name: "Read the objections" }).click();
  const text = `Signed with a stand-in for Hana (${Date.now()})`;
  await page.getByLabel("What is wrong with the table?").fill(text);
  await page.getByRole("button", { name: "Object with Hana" }).click();
  await expect(page.getByText("The wallet did not sign.")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Object with Hana" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: text })).toBeVisible({
    timeout: 90_000,
  });
  expect(asked).toBe(2);
});

test("someone objects with Klever, through Stellar Wallets Kit @testnet", async ({ page }) => {
  test.setTimeout(180_000);
  // Answers the page the way the Klever extension does, which the kit asks.
  const key = Keypair.random();
  await server.fundAddress(key.publicKey());
  const asked: unknown[] = [];
  await page.exposeFunction("signEntry", async (entry: string, how: unknown) => {
    asked.push(how);
    return signWith(key)(entry);
  });
  await page.addInitScript((address) => {
    const { signEntry } = window as unknown as { signEntry: (...all: unknown[]) => unknown };
    const stellar = { getAddress: async () => ({ address }), signAuthEntry: signEntry };
    Object.assign(window, { kleverWallet: { stellar } });
  }, key.publicKey());

  await page.goto("/check/?do=object");
  await page.getByRole("button", { name: "Read the objections" }).click();
  const text = `Signed with a stand-in for Klever (${Date.now()})`;
  await page.getByLabel("What is wrong with the table?").fill(text);
  await page.getByRole("button", { name: "Object with Klever" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: text })).toBeVisible({
    timeout: 90_000,
  });
  expect(asked).toEqual([
    { address: key.publicKey(), networkPassphrase: "Test SDF Network ; September 2015" },
  ]);
});

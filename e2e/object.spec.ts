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

test("someone with no wallet objects with a passkey, twice @testnet", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chrome can stand in for a passkey here");
  test.setTimeout(240_000);
  // A passkey that lives in this test's browser and approves whatever it is asked.
  const chrome = await page.context().newCDPSession(page);
  await chrome.send("WebAuthn.enable");
  const { authenticatorId } = await chrome.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  const object = async () => {
    await page.goto("/check/?do=object");
    await page.getByRole("button", { name: "Read the objections" }).click();
    const text = `Signed with a passkey (${Date.now()})`;
    await page.getByLabel("What is wrong with the table?").fill(text);
    await page.getByRole("button", { name: "Object with a passkey" }).click();
    const mine = page.getByRole("listitem").filter({ hasText: text });
    await expect(mine).toBeVisible({ timeout: 120_000 });
    // The address is a contract, which starts with C. No account ever signed for it.
    await expect(mine).toContainText("Not in the table");
    return { mine, address: await mine.locator(".address").getAttribute("title") };
  };
  const first = await object();
  expect(first.address).toMatch(/^C/);
  // After a reload the browser still knows the account, so the same address objects again.
  const second = await object();
  expect(second.address).toBe(first.address);
  await second.mine.getByRole("button", { name: "Withdraw it" }).click();
  await expect(second.mine).toContainText("Withdrawn", { timeout: 90_000 });
  const { credentials } = await chrome.send("WebAuthn.getCredentials", { authenticatorId });
  expect(credentials).toHaveLength(1);
});

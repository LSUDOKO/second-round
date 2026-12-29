import { createHash } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { Keypair, Networks, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import saved from "../deployments/testnet.json";

/** Keeps tables the way the site's service does, which `vite preview` does not have. */
async function service(page: Page) {
  const kept = new Map<string, string>();
  let down = true;
  await page.route("**/api/tables/*", async (route) => {
    const id = route.request().url().split("/").at(-1) ?? "";
    if (route.request().method() === "GET") {
      const body = kept.get(id);
      return body ? route.fulfill({ body }) : route.fulfill({ status: 404, json: {} });
    }
    // The first try fails, as it does for someone who sent too many requests.
    if (down) {
      down = false;
      return route.fulfill({ status: 429, json: { error: "Too many requests. Wait a minute." } });
    }
    const text = route.request().postData() ?? "";
    const hash = createHash("sha256").update(text).digest("hex");
    kept.set(hash, text);
    return route.fulfill({ json: { hash } });
  });
  return kept;
}

const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.setViewportSize({ width: 1280, height: 720 });
};

test("a lead publishes, deposits, and three people are paid @testnet", async ({ page }) => {
  test.setTimeout(420_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await service(page);
  await page.goto("/start/");
  await page.getByRole("button", { name: "Make a practice table" }).click();
  await expect(page.getByText("Every payment in it would arrive today.")).toBeVisible({
    timeout: 90_000,
  });
  const notice = page.getByLabel("How long can people object?");
  await expect(notice).toHaveValue("30");
  // The practice notice is never kept for another table.
  await page.getByLabel("Who is owed what").setInputFiles("deployments/testnet-table.json");
  await expect(notice).toHaveValue("259200", { timeout: 60_000 });
  await expect(notice.locator('option[value="30"]')).toHaveCount(0);
  await expect(page.getByLabel("Before publishing this file")).toHaveValue("");
  await page.getByRole("button", { name: "Create the repayment" }).click();
  await expect(page.locator("#review:invalid")).toHaveCount(1);
  // Choosing the throwaway key again finds the one that holds the money.
  const signer = page.getByText("You sign as");
  const before = await signer.textContent();
  await page.getByRole("button", { name: "Sign with something else" }).click();
  await expect(page.getByLabel("With my Hana wallet")).toBeEnabled();
  await page.getByRole("button", { name: "Make a practice table" }).click();
  await expect(notice).toHaveValue("30", { timeout: 90_000 });
  await expect(signer).toHaveText(before ?? "");
  await accessible(page);
  await page.getByRole("button", { name: "Create the repayment" }).click();

  // The address is kept even though the table could not be shared.
  await expect(page).toHaveURL(/\?contract=C[A-Z2-7]{55}$/, { timeout: 120_000 });
  await page.getByRole("button", { name: "Put it online" }).click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Tell the people" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByLabel("A message you can send them")).toHaveValue(
    /check\/\?do=object&contract=C[A-Z2-7]{55}\n\nYou need no Stellar account/,
  );

  await page.getByLabel("Amount that came back").fill("2000", { timeout: 90_000 });
  await page.getByRole("button", { name: "Deposit it" }).click();
  await expect(page.getByRole("alert")).toContainText("can send at most 1000 MOCK");
  await page.getByLabel("Amount that came back").fill("80");
  await page.getByRole("button", { name: "Deposit it" }).click();
  await expect(page.getByRole("link", { name: "Sent up to 80 MOCK" })).toBeVisible({
    timeout: 90_000,
  });
  await page.getByLabel("XLM to help people").fill("3");
  await page.getByRole("button", { name: "Add the XLM" }).click();
  await expect(page.getByText("3 XLM is there now")).toBeVisible({ timeout: 90_000 });
  await accessible(page);

  await page.getByRole("link", { name: "who is waiting" }).click();
  await page.getByRole("button", { name: "Send it to all 3" }).click({ timeout: 60_000 });
  // Each share is rounded down.
  await expect(page.getByText("Sent 79.9999999 MOCK.")).toBeVisible({ timeout: 120_000 });
  console.log(page.url());
});

test("a lead uses Albedo, then replaces and cancels @testnet", async ({ page, context }) => {
  test.setTimeout(420_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await service(page);
  // Answers in a window of its own, with the messages that Albedo's own library uses.
  const key = Keypair.random();
  const asked: string[] = [];
  await context.exposeFunction("answer", (request: Record<string, string>) => {
    asked.push(request.intent ?? "");
    if (request.intent === "public_key") return { pubkey: key.publicKey() };
    if (asked.length === 2) return { error: { code: -4, message: "Rejected" } };
    expect(request.network).toBe("testnet");
    const tx = TransactionBuilder.fromXDR(request.xdr ?? "", Networks.TESTNET) as Transaction;
    tx.sign(key);
    return { signed_envelope_xdr: tx.toXDR() };
  });
  await context.route("https://albedo.link/confirm", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<script>
        addEventListener("message", async ({ data, source, origin }) => {
          const albedoIntentResult = { __reqid: data.__reqid, ...(await answer(data)) };
          source.postMessage({ albedoIntentResult }, origin);
        });
        opener.postMessage({ albedo: { protocol: 3 } }, "*");
      </script>`,
    }),
  );
  /** Signs each time the page asks, until something else shows up. */
  const signUntil = async (sign: string) => {
    const done = page.getByText(sign).first();
    const open = page.getByRole("button", { name: "Open Albedo" });
    for (;;) {
      await expect(open.or(done).first()).toBeVisible({ timeout: 120_000 });
      if (await done.isVisible()) return;
      await open.click();
      await expect(open).toHaveCount(0);
    }
  };

  await page.goto("/start/");
  await page.getByLabel("With my Albedo wallet").check();
  await page.getByRole("button", { name: "Make a practice table" }).click();
  await signUntil("The wallet did not sign.");
  await page.getByRole("button", { name: "Make a practice table" }).click();
  await signUntil("Every payment in it would arrive today.");
  await page.getByLabel("How long can people object?").selectOption("86400");
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Create the repayment" }).click();
  await signUntil("Put the table online");
  await page.getByRole("link", { name: "Download the table" }).click();
  const table = await (await file).path();
  await page.getByRole("button", { name: "Put it online" }).click();
  await expect(page.getByText("To object before it locks")).toBeVisible({ timeout: 60_000 });

  // Someone comes back later, with the address and the file.
  await page.reload();
  await expect(page.getByText("To object before it locks")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("With my Albedo wallet").check();
  await page.getByLabel("Replace it with another table").setInputFiles(table);
  await expect(page.getByText("No person's line changed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Albedo" })).toHaveCount(0);
  const confirm = page.getByRole("button", { name: "Replace the table and restart review" });
  const peer = page.getByLabel("Compare a reviewer’s summary");
  await peer.setInputFiles("fixtures/impact/after.json");
  await expect(confirm).toBeDisabled();
  const agreement = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download the summary without claimant rows" }).click();
  await peer.setInputFiles(await (await agreement).path());
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await signUntil("Replaced. The notice period starts again");
  await expect(page.getByRole("button", { name: "Cancel the repayment" })).toBeEnabled();
  await page.getByRole("button", { name: "Cancel the repayment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it for good" }).click();
  await signUntil("Cancelled. Nothing will be paid.");
  // One refused, then: the practice money, its contract, the repayment, the other table, the end.
  expect(asked.filter((one) => one === "tx").length).toBe(6);
});

test("a table that cannot be repaid here is refused, and so is another contract @testnet", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/start/");
  await page.getByLabel("Who is owed what").setInputFiles("data/comet/table.json");
  await expect(page.getByRole("alert")).toContainText("is for the main network", {
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: "Create the repayment" })).toHaveCount(0);

  // An earlier build of ours: every function is the same, and only the code differs.
  await page.goto("/start/?contract=CBMAN35P5ZYYBGD5NPAAIGL77BCPPGGBVQAVBW7FGYE2ULXYKMWF2RGJ");
  await expect(page.getByRole("alert")).toContainText("does not run the Second Round code", {
    timeout: 60_000,
  });
  await expect(page.getByRole("button", { name: "Deposit it" })).toHaveCount(0);

  // Anyone can deposit into somebody else's repayment. This one is locked, so nobody can change it.
  await page.goto(`/start/?contract=${saved.contract}`);
  await expect(page.getByRole("button", { name: "Deposit it" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Cancel the repayment" })).toHaveCount(0);
});

test("a lead signs with Rabet, through Stellar Wallets Kit @testnet", async ({ page }) => {
  test.setTimeout(180_000);
  await service(page);
  // Answers the page the way the Rabet extension does. It can sign whole transactions only.
  const key = Keypair.random();
  const networks: string[] = [];
  await page.exposeFunction("signAll", (xdr: string, network: string) => {
    networks.push(network);
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    tx.sign(key);
    return { xdr: tx.toXDR() };
  });
  await page.addInitScript((publicKey) => {
    const { signAll } = window as unknown as { signAll: (...all: unknown[]) => unknown };
    Object.assign(window, { rabet: { connect: async () => ({ publicKey }), sign: signAll } });
  }, key.publicKey());

  await page.goto("/start/");
  await page.getByLabel("With another wallet").check();
  await page.getByLabel("Which wallet").selectOption("Rabet");
  await page.getByRole("button", { name: "Make a practice table" }).click();
  await expect(page.getByText("Every payment in it would arrive today.")).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByText("You sign as")).toContainText(key.publicKey());
  await page.getByRole("button", { name: "Create the repayment" }).click();
  await page.waitForURL(/contract=C/, { timeout: 120_000 });
  expect(new Set(networks)).toEqual(new Set(["testnet"]));
});

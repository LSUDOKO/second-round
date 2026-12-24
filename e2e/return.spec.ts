import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import crossed from "../deployments/cross-chain.json";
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

const burned = `0x${"ab".repeat(32)}`;

test("money from another chain says what is wrong before anything is sent", async ({ page }) => {
  await page.route("https://iris-api-sandbox.circle.com/**", (route) =>
    route.fulfill({
      json: { messages: [{ status: "complete", message: "0x00", attestation: "0x" }] },
    }),
  );
  await page.goto("/return/");
  await page.getByRole("button", { name: "Send it with my browser wallet" }).click();
  await expect(page.getByText("This browser has no wallet for that chain.")).toBeVisible();

  const finish = page.getByRole("button", { name: "Bring it in" });
  await page.getByLabel("Or finish one that was already sent").fill("0x12");
  await finish.click();
  await expect(page.getByText("This is not a transaction hash.")).toBeVisible();
  await page.getByLabel("Or finish one that was already sent").fill(burned);
  await finish.click();
  await expect(page.getByText("does not say where on Stellar")).toBeVisible();
});

/** A browser wallet that signs nothing, and remembers what it was asked. */
async function addWallet(page: Page) {
  await page.addInitScript((hash) => {
    const sent: { to: string; data: string }[] = [];
    const asked: string[] = [];
    const answers: Record<string, (params: { to: string; data: string }[]) => unknown> = {
      eth_requestAccounts: () => ["0xd8fa6c9dd18dd91bfc345b336c1ea697550bf6dd"],
      eth_chainId: () => "0x4cef52",
      wallet_switchEthereumChain: () => null,
      eth_blockNumber: () => "0x10",
      eth_sendTransaction: ([tx]) => {
        if (tx) sent.push(tx);
        return hash;
      },
      eth_getTransactionReceipt: () => ({
        transactionHash: hash,
        blockNumber: "0x1",
        status: "0x1",
        logs: [],
      }),
    };
    Object.assign(window, {
      sent,
      asked,
      ethereum: {
        request: async ({ method, params }: { method: string; params: never }) => {
          asked.push(method);
          const answer = answers[method];
          if (!answer) throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
          return answer(params);
        },
      },
    });
  }, burned);
}

test("a browser wallet is asked for exactly the burn that reaches the repayment @testnet", async ({
  page,
}) => {
  await addWallet(page);
  let asked = "";
  await page.route("https://iris-api-sandbox.circle.com/**", (route) => {
    asked = route.request().url();
    return route.fulfill({ status: 500 });
  });
  await page.goto("/return/");
  await page.getByLabel("Test USDC to send").fill("2.5");
  await page.getByRole("button", { name: "Send it with my browser wallet" }).click();
  await expect(page.getByText("The network is busy.")).toBeVisible({ timeout: 45_000 });
  expect(asked).toContain(`/v2/messages/26?transactionHash=${burned}`);
  const sent = await page.evaluate(
    () => (window as never as { sent: { to: string; data: string }[] }).sent,
  );
  expect(sent).toHaveLength(2);
  const amount = (2_500_000).toString(16).padStart(64, "0");
  expect(sent[0]?.data).toContain(amount);
  expect(sent[1]?.to.toLowerCase()).toBe("0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa");
  expect(sent[1]?.data).toContain(amount);
  expect(sent[1]?.data).toContain(Buffer.from(crossed.contract).toString("hex"));
});

test("a wallet is asked for nothing if the repayment could not use the money @testnet", async ({
  page,
}) => {
  await addWallet(page);
  await page.goto("/return/");
  const send = page.getByRole("button", { name: "Send it with my browser wallet" });
  await page.getByLabel("Which repayment gets it").fill(open.contract); // It owes only XLM.
  await send.click();
  await expect(page.getByText("does not owe test USDC")).toBeVisible({ timeout: 30_000 });

  await page.getByLabel("Which repayment gets it").fill(crossed.contract);
  await page.getByLabel("Test USDC to send").fill("1000001");
  await send.click();
  await expect(page.getByText("can only take")).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => (window as never as { asked: string[] }).asked)).toEqual([]);
});

test("a return from Arc shows where it came from and where it went @testnet", async ({ page }) => {
  await page.goto("/return/");
  await page.getByRole("button", { name: "Use one we sent" }).click();
  await page.getByRole("button", { name: "Bring it in" }).click();
  await expect(page.getByRole("heading", { name: "10 USDC from Arc Testnet" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("It already arrived.")).toBeVisible();
});

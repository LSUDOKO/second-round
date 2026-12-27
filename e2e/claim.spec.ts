import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import saved from "../deployments/testnet.json";
import published from "../deployments/testnet-table.json";
import { toTable, toUnits } from "../src/lib/debts";
import { toJson } from "../src/lib/file";
import { contractId, PASSPHRASE, server, submit, waitUntil } from "../src/lib/network";
import { create, send } from "../src/lib/repayment";
import { signWith } from "../src/lib/story";

const TABLE = "deployments/testnet-table.json";
const dee = published.assets[0]?.rows[3]?.claimant ?? "";

/** Answers the page the way the Varial extension does, and counts what it was asked to sign. */
async function wallet(page: Page, key: Keypair) {
  const asked = { times: 0 };
  await page.exposeFunction("signEntry", async (entry: string) => {
    asked.times++;
    return (await signWith(key)(entry)).signedAuthEntry;
  });
  await page.addInitScript(
    ({ publicKey, networkPassphrase }) => {
      const answers: Record<string, object> = {
        REQUEST_CONNECTION_STATUS: { isConnected: true },
        REQUEST_ALLOWED_STATUS: { isAllowed: true },
        REQUEST_ACCESS: { publicKey },
        REQUEST_NETWORK_DETAILS: { networkDetails: { network: "TESTNET", networkPassphrase } },
      };
      window.addEventListener("message", async ({ data }) => {
        if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
        const answer =
          data.type === "SUBMIT_AUTH_ENTRY"
            ? {
                signedAuthEntry: await (
                  window as unknown as { signEntry: (entry: string) => Promise<string> }
                ).signEntry(data.entryXdr),
                signerAddress: publicKey,
              }
            : answers[data.type];
        window.postMessage(
          { source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: data.messageId, ...answer },
          window.location.origin,
        );
      });
    },
    { publicKey: key.publicKey(), networkPassphrase: PASSPHRASE },
  );
  return asked;
}

async function lookUp(page: Page, table: string | { text: string }, address: string) {
  await page
    .getByLabel("The published table")
    .setInputFiles(
      typeof table === "string"
        ? table
        : { name: "table.json", mimeType: "application/json", buffer: Buffer.from(table.text) },
    );
  await page.getByLabel("Your Stellar address").fill(address);
  await page.getByRole("button", { name: "Look up" }).click();
}

test("a secret key is refused and cleared", async ({ page }) => {
  await page.goto(`/claim/?contract=${saved.contract}`);
  await lookUp(page, TABLE, Keypair.random().secret());
  await expect(page.getByText("That is a secret key")).toBeVisible();
  await expect(page.getByLabel("Your Stellar address")).toHaveValue("");
});

test("a link to another site is refused, and a link to this one is read", async ({ page }) => {
  await page.goto("/claim/");
  const field = page.getByLabel("Repayment contract, or the link you were sent");
  await field.fill(`https://second-round.example.com/claim/?contract=${saved.contract}`);
  await page.getByLabel("Your Stellar address").fill(dee);
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(
    page.getByText("goes to second-round.example.com, which is not this site"),
  ).toBeVisible();
  await field.fill(`${new URL(page.url()).origin}/claim/?contract=${saved.contract}`);
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(field).toHaveValue(saved.contract);
});

test("a contract with other code is refused @testnet", async ({ page }) => {
  // An earlier build of ours: every function is the same, and only the code differs.
  await page.goto("/claim/?contract=CBMAN35P5ZYYBGD5NPAAIGL77BCPPGGBVQAVBW7FGYE2ULXYKMWF2RGJ");
  await lookUp(page, TABLE, Keypair.random().publicKey());
  await expect(page.getByText("does not run the Second Round code")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole("button", { name: "Collect with Varial" })).toHaveCount(0);
});

test("a link is enough, without the table file @testnet", async ({ page }) => {
  await page.goto(`/claim/?contract=${saved.contract}`);
  await page.getByLabel("Your Stellar address").fill(dee);
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByText("this is the table it was given")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("article")).toContainText("Paid here70 MOCK");

  // The ledger's own payments, which add up to what the contract says.
  const payments = page.getByRole("table", { name: "Payments you got" });
  await expect(payments.getByRole("row")).not.toHaveCount(0, { timeout: 30_000 });
  const amounts = await payments.locator("td:nth-of-type(1)").allInnerTexts();
  const paid = amounts.filter((text) => text.endsWith("MOCK")).map(Number.parseFloat);
  expect(paid.reduce((sum, one) => sum + one, 0)).toBe(70);
  await expect(page.getByText("The XLM came from the repayment's budget.")).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download them as a spreadsheet" }).click(),
  ]);
  const text = await readFile(await file.path(), "utf8");
  expect(text.trim().split("\n")).toHaveLength(amounts.length + 1);
});

test("another table is refused @testnet", async ({ page }) => {
  await page.goto(`/claim/?contract=${saved.contract}`);
  const text = (await readFile(TABLE, "utf8")).replace("Demo repayment", "Other repayment");
  await lookUp(page, { text }, Keypair.random().publicKey());
  await expect(page.getByText("not the table file that the contract was given")).toBeVisible({
    timeout: 60_000,
  });
});

test("someone with no account collects from a repayment made elsewhere @testnet", async ({
  page,
}) => {
  test.setTimeout(420_000);
  const [lead, issuer, payee] = [Keypair.random(), Keypair.random(), Keypair.random()];
  const mock = new Asset("MOCK", issuer.publicKey());
  const asset = `MOCK:${issuer.publicKey()}`;
  await server.fundAddress(lead.publicKey());
  await submit(
    lead,
    [
      Operation.createAccount({ destination: issuer.publicKey(), startingBalance: "2" }),
      Operation.changeTrust({ asset: mock }),
      Operation.payment({
        source: issuer.publicKey(),
        destination: lead.publicKey(),
        asset: mock,
        amount: "100",
      }),
    ],
    [issuer],
  );
  await submit(lead, [Operation.createStellarAssetContract({ asset: mock })]);
  const debts = [
    {
      asset,
      claimant: payee.publicKey(),
      payTo: payee.publicKey(),
      owed: toUnits("100"),
      paid: 0n,
    },
  ];
  const table = toTable(
    {
      name: "Claim page test (MOCK money)",
      network: "testnet",
      sources: [],
      excluded: [],
      roundOne: { [asset]: { paid: "0", of: "1" } },
    },
    debts,
  );
  const { client } = await create(
    lead,
    table,
    new Uint8Array(await readFile("deployments/second_round.wasm")),
    { returnTo: lead.publicKey(), notice: 5n, budgetPeriod: 86_400n },
  );
  await waitUntil((await client.config()).result.locks_at);
  const from = lead.publicKey();
  await send(client.deposit({ from, asset: contractId(mock), amount: toUnits("40") }));
  await send(client.top_up({ from, amount: toUnits("5") }));

  const asked = await wallet(page, payee);
  await page.goto(`/claim/?contract=${client.options.contractId}`);
  await lookUp(page, { text: toJson(table) }, payee.publicKey());
  await expect(page.getByText("no account on Stellar yet")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Collect with Varial" }).click();
  await expect(page.getByRole("link", { name: "Paid. See the transaction" })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.getByText("The other 60 MOCK has not come back yet")).toBeVisible({
    timeout: 60_000,
  });
  expect(asked.times).toBe(1);
  const { balanceEntry } = await server.getAssetBalance(payee.publicKey(), mock, PASSPHRASE);
  expect(balanceEntry?.amount).toBe("400000000");
  console.log(
    await page.getByRole("link", { name: "Paid. See the transaction" }).getAttribute("href"),
  );
});

test("the address can come from a wallet, and a missing wallet is named", async ({ page }) => {
  const address = "GA5XIGA5C7QTPTWXQHY6MCJRMTRZDOSHR6EFIBNDQTCQHG262N4GGKTM";
  await page.addInitScript((address) => {
    const stellar = { getAddress: async () => ({ address }) };
    Object.assign(window, { kleverWallet: { stellar } });
  }, address);
  await page.goto("/claim/");
  const from = page.getByRole("group", { name: "Or take it from a wallet" });
  await from.getByRole("button", { name: "Hana" }).click();
  await expect(from.getByRole("status")).toContainText("Hana is not available");
  await expect(page.getByLabel("Your Stellar address")).toHaveValue("");
  await from.getByRole("button", { name: "Klever" }).click();
  await expect(page.getByLabel("Your Stellar address")).toHaveValue(address);
  await expect(from.getByRole("status")).toHaveText("This is the address Klever is set to.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

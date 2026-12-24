import { Address, Asset, Keypair, nativeToScVal, Operation, xdr } from "@stellar/stellar-sdk";
import { createPublicClient, http, pad } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";
import { bringIn, parseMessage, USDC, waitForSigned } from "../lib/bridge";
import { CHAINS } from "../lib/chains";
import { fromUnits, toTable, toUnits } from "../lib/debts";
import { burn } from "../lib/evm";
import { TableError, toAsset, toJson } from "../lib/file";
import { contractId, contractLink, server, sleep, submit, txLink, waitUntil } from "../lib/network";
import { create } from "../lib/repayment";
import { countArrived } from "../lib/returns";
import { sendWaiting } from "../lib/state";
import { run } from "./run";

/** Circle's contract that burns USDC on Stellar testnet. */
const BURNER = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";
const ARC = 26;
const at = (name: string) => new URL(`../../deployments/${name}`, import.meta.url);

/**
 * Stolen USDC sits on another chain, and comes back from there. Everything is real except its
 * value: Circle's test contracts, two test networks, and throwaway accounts. It needs no keys.
 */
run("bun run cross-chain [--save]", [0, 1], async ([flag]) => {
  const transactions: { step: string; hash: string }[] = [];
  const did = (step: string, hash: string) => {
    transactions.push({ step, hash });
    console.log(`${step}\n  ${hash.startsWith("0x") ? CHAINS[ARC].tx + hash : txLink(hash)}`);
  };
  const usdc = toAsset(USDC);
  const token = contractId(usdc);
  const lead = Keypair.random();
  const people = Array.from({ length: 3 }, () => Keypair.random());
  const send = (call: Parameters<typeof submit>[1][0]) => submit(lead, [call] as never);

  console.log("\nBefore: a repayment in test USDC, and 10 USDC that a finder holds on Arc\n");
  await server.fundAddress(lead.publicKey());
  const bought = await submit(
    lead,
    [
      Operation.changeTrust({ asset: usdc }),
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "2000",
        destination: lead.publicKey(),
        destAsset: usdc,
        destAmount: "10.5",
        path: [],
      }),
      ...people.flatMap((key) => [
        Operation.createAccount({ destination: key.publicKey(), startingBalance: "2" }),
        Operation.changeTrust({ asset: usdc, source: key.publicKey() }),
      ]),
    ],
    people,
  );
  did(
    "Bought 10.5 test USDC on Stellar's exchange, and opened three people's accounts",
    bought.hash,
  );
  const table = toTable(
    {
      name: "A repayment in test USDC, paid from another chain",
      network: "testnet",
      sources: ["Throwaway testnet addresses made by bun run cross-chain"],
      excluded: [],
      roundOne: { [USDC]: { paid: "0", of: "1" } },
    },
    // Of 10 USDC that come back, they get 6, 3 and 1. It is large, so that it never fills up.
    ["600000", "300000", "100000"].map((owed, i) => {
      const address = people[i]?.publicKey() ?? "";
      return { asset: USDC, claimant: address, payTo: address, owed: toUnits(owed), paid: 0n };
    }),
  );
  const wasm = await Bun.file(at("second_round.wasm")).bytes();
  const terms = { returnTo: lead.publicKey(), notice: 1n, budgetPeriod: 1n };
  const made = await create(lead, table, wasm, terms);
  const contract = made.client.options.contractId;
  did("Published the repayment", made.hash);

  const key = privateKeyToAccount(generatePrivateKey());
  const { sequence } = await server.getLatestLedger();
  const amount = nativeToScVal(toUnits("10.5"), { type: "i128" });
  const me = new Address(lead.publicKey()).toScVal();
  const call = (contract: string, name: string, args: xdr.ScVal[]) =>
    send(Operation.invokeContractFunction({ contract, function: name, args }) as never);
  await call(token, "approve", [
    me,
    new Address(BURNER).toScVal(),
    amount,
    nativeToScVal(sequence + 1000, { type: "u32" }),
  ]);
  // With this word Circle also sends the transaction on Arc, where the finder has nothing yet.
  const forward = new Uint8Array(32);
  forward.set(new TextEncoder().encode("cctp-forward"));
  const left = await call(BURNER, "deposit_for_burn_with_hook", [
    me,
    amount,
    nativeToScVal(ARC, { type: "u32" }),
    xdr.ScVal.scvBytes(Uint8Array.fromHex(pad(key.address).slice(2))),
    new Address(token).toScVal(),
    xdr.ScVal.scvBytes(new Uint8Array(32)),
    nativeToScVal(toUnits("0.1"), { type: "i128" }),
    nativeToScVal(1000, { type: "u32" }),
    xdr.ScVal.scvBytes(forward),
  ]);
  did("Moved the USDC to the finder on Arc Testnet", left.hash);
  const arc = createPublicClient({ chain: arcTestnet, transport: http() });
  for (let tries = 0; (await arc.getBalance({ address: key.address })) === 0n; tries++) {
    if (tries === 40) throw new TableError("The USDC has not reached Arc. Try again later.");
    await sleep(3000);
  }

  console.log("\nThe return: the finder sends 10 USDC back from Arc\n");
  const hash = await burn(ARC, http(), key, contract, 10_000_000n);
  did("Burned 10 USDC on Arc, for this repayment", hash);
  const signed = await waitForSigned(ARC, hash);
  const { amount: back } = parseMessage(signed.message);
  const arrived = await bringIn(signed, send as never);
  did(`Minted ${fromUnits(back)} USDC on Stellar, straight into the repayment`, arrived.hash);
  await waitUntil((await made.client.config()).result.locks_at);
  for (const { hash } of await countArrived(contract, table, send as never)) {
    did("Counted it for the people in the table", hash);
  }
  for (const { hash, paid } of await sendWaiting(contract, table, send as never)) {
    did(`Paid ${fromUnits(paid)} USDC to three people`, hash);
  }
  console.log(`\nDone. The repayment is ${contractLink(contract)}`);

  if (flag !== "--save") return;
  await Bun.write(
    at("cross-chain.json"),
    `${JSON.stringify({ contract, burn: hash, mint: arrived.hash, transactions }, null, 2)}\n`,
  );
  await Bun.write(at("cross-chain-table.json"), toJson(table));
});

import {
  Address,
  Keypair,
  Operation,
  rpc,
  scValToNative,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { FORWARDER, parseMessage } from "../src/lib/bridge";
import { explain, UserError } from "../src/lib/errors";
import { TableError } from "../src/lib/file";
import { PASSPHRASE, server, submit } from "../src/lib/network";
import { OBJECTIONS } from "../src/lib/objections";
import { checkCode, type Payer } from "../src/lib/repayment";

/** The most one call may cost, in stroops. Paying 60 people in one call costs less than this. */
const MAX_COST = 50_000_000n;
/** Below this many stroops the service starts again with a new account. */
const LOW = 1_000_000_000n;

type Call = Parameters<Payer>[0];

const borrows = (auth: xdr.SorobanAuthorizationEntry[]) =>
  auth.some(({ credentials }) => credentials.type.endsWith("SourceAccount"));

/**
 * Takes the one call out of an unsigned transaction, and names the repayment that it is about. The
 * service pays only for `claim`, which the payee has signed, for `count` and `deliver`, which need
 * no signature, for a signed objection, and for bringing USDC from another chain into a repayment.
 * It never lends its own authority. So a call that needs a signature must bring one: otherwise the
 * trial run fills it in for the account that pays.
 */
export function parseCall(text: string): { contract: string; name: string; call: Call } {
  const refuse = () =>
    new TableError(
      "The service only pays the fee of a claim, a count, a delivery, an objection or a crossing.",
    );
  let tx: ReturnType<typeof TransactionBuilder.fromXDR>;
  try {
    tx = TransactionBuilder.fromXDR(text, PASSPHRASE);
  } catch {
    throw refuse();
  }
  const [call, ...more] = tx.operations;
  if (more.length || call?.type !== "invokeHostFunction" || call.source) throw refuse();
  if (call.func.type !== "hostFunctionTypeInvokeContract") throw refuse();
  const { contractAddress, functionName } = call.func.invokeContract;
  const name = functionName.toString();
  const auth = call.auth ?? [];
  const contract = Address.fromScAddress(contractAddress).toString();
  const [first] = call.func.invokeContract.args;
  const about = first && scValToNative(first);
  const found = (repayment: string) => ({
    contract: repayment,
    name,
    call: Operation.invokeHostFunction(call),
  });
  if (!auth.length) {
    if (name === "count" || name === "deliver") return found(contract);
    // Circle checks its own signature. Here only the repayment that gets the money matters.
    if (contract === FORWARDER && name === "mint_and_forward" && about instanceof Uint8Array)
      return found(parseMessage(about).to);
    throw refuse();
  }
  if (borrows(auth)) throw refuse();
  if (name === "claim") return found(contract);
  // The objections contract calls the repayment, so that one must run our code too.
  if (contract === OBJECTIONS && (name === "object" || name === "withdraw") && about?.length === 56)
    return found(about);
  throw refuse();
}

/**
 * Sends a call again if the ledger changed after the trial run, which makes the network refuse all
 * of it. Nothing happened then, so the signature is still good. Each try begins with a new trial.
 */
export async function sendAgain<T>(send: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await send();
    } catch (error) {
      if (tries === 3 || !String(error).endsWith(" FAILED")) throw error;
    }
  }
}

/** Pays for one call, after a trial run shows that it pays someone and what it costs. */
export async function pay(from: Keypair, text: string, wasm: Uint8Array) {
  const { contract, name, call } = parseCall(text);
  await checkCode(contract, wasm);
  const trial = await server.simulateTransaction(
    new TransactionBuilder(await server.getAccount(from.publicKey()), {
      fee: "100",
      networkPassphrase: PASSPHRASE,
    })
      .addOperation(call)
      .setTimeout(60)
      .build(),
  );
  if (rpc.Api.isSimulationError(trial)) throw explain(new Error(trial.error));
  if (borrows(trial.result?.auth ?? [])) throw new Error("A call asked for the payer's authority");
  if (BigInt(trial.minResourceFee) > MAX_COST) throw new UserError("CostsTooMuch");
  // The contract refuses a claim that pays nothing and a count that finds nothing.
  const result = trial.result && scValToNative(trial.result.retval);
  if (name === "deliver" && !result?.paid) throw new UserError("NothingDue");
  const { hash, value } = await sendAgain(() => submit(from, [call]));
  return { hash, value: value?.toXDR("base64") };
}

/**
 * The account that pays. The service makes it, so nobody ever sees its key, and starts again with
 * a new one when it runs low. On the main network this would be an account that a team funds.
 */
export async function account(storage: {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}): Promise<Keypair> {
  const secret = await storage.get<string>("payer");
  if (secret) {
    const payer = Keypair.fromSecret(secret);
    const entry = await server.getAccountEntry(payer.publicKey()).catch((error: unknown) => {
      // After a testnet reset the account is gone. Any other failure is not a reason to replace it.
      if (String(error).includes("not found")) return undefined;
      throw error;
    });
    if (entry && entry.balance > LOW) return payer;
  }
  const payer = Keypair.random();
  await server.fundAddress(payer.publicKey());
  await storage.put("payer", payer.secret());
  return payer;
}

import saved from "../deployments/testnet.json";
import published from "../deployments/testnet-table.json";
import { Client } from "../src/generated/client";
import { toAsset } from "../src/lib/file";
import { contractId, PASSPHRASE, RPC_URL } from "../src/lib/network";

/** Unsigned transactions that ask the contract for its state. They are only ever simulated. */
export type ContractReads = { config: string; assets: { asset: string; paid: string[] }[] };

/** Runs when the site is built, and in tests. It needs no network. */
export async function contractReads(): Promise<ContractReads> {
  const client = new Client({
    contractId: saved.contract,
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
  });
  const offline = { simulate: false, timeoutInSeconds: 0 };
  const encode = async (call: ReturnType<Client["config" | "asset" | "paid"]>) => {
    const { raw } = await call;
    if (!raw) throw new Error("The SDK did not build the transaction");
    return raw.build().toXDR();
  };
  return {
    config: await encode(client.config(offline)),
    assets: await Promise.all(
      published.assets.map(async ({ asset, rows }) => {
        const token = contractId(toAsset(asset));
        return {
          asset: await encode(client.asset({ asset: token }, offline)),
          // ponytail: one read per row. Fine for this small table; a long one needs a batch read.
          paid: await Promise.all(
            rows.map((_, row) => encode(client.paid({ asset: token, row }, offline))),
          ),
        };
      }),
    ),
  };
}

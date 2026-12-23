import reads from "virtual:contract-reads";
import { HORIZON_URL, RPC_URL } from "../src/lib/endpoints";

/** What the published repayment's contract says right now. */
export type Live = { locksAt: bigint; cancelled: boolean; fileHash: string; pools: LivePool[] };
export type LivePool = { counted: bigint; delivered: bigint; paid: bigint[] };

/** The part of a Horizon account that decides whether it can receive a payment. */
export type Account = {
  balances: {
    asset_code?: string;
    asset_issuer?: string;
    balance: string;
    limit?: string;
    is_authorized?: boolean;
  }[];
};

type ScVal = Record<string, unknown>;

/** Turns the network's JSON form of a contract value into a plain one. */
export function plain(value: ScVal): unknown {
  const [[type, inner] = []] = Object.entries(value);
  if (type === "vec") return (inner as ScVal[]).map(plain);
  if (type === "map") {
    const pairs = inner as { key: ScVal; val: ScVal }[];
    return Object.fromEntries(pairs.map(({ key, val }) => [plain(key), plain(val)]));
  }
  return type === "i64" || type === "u64" ? BigInt(inner as string) : inner;
}

async function read<T>(transaction: string): Promise<T> {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: { transaction, xdrFormat: "json" },
    }),
  });
  const { result, error } = await response.json();
  const value = result?.results?.[0]?.returnValueJson;
  if (!value) throw new Error(result?.error ?? error?.message ?? "The network sent no result");
  return plain(value) as T;
}

/** Throws if any part cannot be read, so a failure is never shown as zero. */
export async function readLive(): Promise<Live> {
  const [config, ...pools] = await Promise.all([
    read<{ locks_at: bigint; cancelled: boolean; file_hash: string }>(reads.config),
    ...reads.assets.map(async ({ asset, paid }): Promise<LivePool> => {
      const [[, pool], ...rows] = await Promise.all([
        read<[unknown, { counted: bigint; delivered: bigint }]>(asset),
        ...paid.map((row) => read<bigint>(row)),
      ]);
      return { ...pool, paid: rows };
    }),
  ]);
  return {
    locksAt: config.locks_at,
    cancelled: config.cancelled,
    fileHash: config.file_hash,
    pools,
  };
}

/** The account at a G... address, or undefined if nobody has opened it. */
export async function readAccount(address: string): Promise<Account | undefined> {
  const response = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Horizon answered ${response.status}`);
  return response.json();
}

import { Asset, Keypair, rpc, StrKey, xdr } from "@stellar/stellar-sdk";
import { fromUnits } from "./amount";
import { PUBLIC_RPC_URL } from "./endpoints";
import { UserError } from "./errors";
import { type TableFile, toAsset } from "./file";
import { server } from "./network";
import type { Account } from "./receive";

/** The network answers for at most this many entries at a time. */
const PER_CALL = 200;
/** What a token's issuer has reserved the right to do. */
export type Issuer = {
  asset: string;
  mustApprove: boolean;
  canFreeze: boolean;
  canTakeBack: boolean;
};

export type Accounts = {
  /** By address. An address that is missing has no account. */
  payees: Map<string, Account>;
  issuers: Issuer[];
};

const toId = (key: xdr.PublicKey) => StrKey.encodeEd25519PublicKey(key.value.toBytes() as Buffer);
const accountKey = (id: string) =>
  xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(id).xdrAccountId() }),
  );

/**
 * Reads every account and trustline that a table pays to, straight from the ledger's state. One
 * call answers for 100 people, where Horizon needs a call for each.
 */
export async function readAccounts({ network, assets }: TableFile): Promise<Accounts> {
  const from = network === "testnet" ? server : new rpc.Server(PUBLIC_RPC_URL);
  const people = new Set<string>();
  const wanted = new Map<string, xdr.LedgerKey>();
  const want = (key: xdr.LedgerKey) => wanted.set(key.toXDR("base64"), key);
  for (const { asset, rows } of assets) {
    const token = toAsset(asset);
    if (!token.isNative()) want(accountKey(token.getIssuer() ?? ""));
    for (const { payTo } of rows) {
      if (!payTo.startsWith("G")) continue;
      people.add(payTo);
      want(accountKey(payTo));
      if (token.isNative()) continue;
      const accountId = Keypair.fromPublicKey(payTo).xdrAccountId();
      const line = token.toTrustLineXDRObject();
      want(xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset: line })));
    }
  }

  const keys = [...wanted.values()];
  const calls = Array.from({ length: Math.ceil(keys.length / PER_CALL) }, (_, i) =>
    from.getLedgerEntries(...keys.slice(i * PER_CALL, (i + 1) * PER_CALL)),
  );
  const answers = await Promise.all(calls).catch((cause) => {
    throw new UserError("NetworkBusy", { cause });
  });

  const payees: Accounts["payees"] = new Map();
  const flags = new Map<string, number>();
  const entries = answers.flatMap((answer) => answer.entries.map(({ val }) => val));
  for (const entry of entries) {
    if (entry.type !== "account") continue;
    const id = toId(entry.account.accountId);
    flags.set(id, entry.account.flags);
    if (people.has(id)) payees.set(id, { balances: [] });
  }
  for (const entry of entries) {
    if (entry.type !== "trustline") continue;
    const { accountId, asset, balance, limit, flags } = entry.trustLine;
    const { code, issuer } = Asset.fromOperation(asset as xdr.Asset);
    payees.get(toId(accountId))?.balances.push({
      asset_code: code,
      asset_issuer: issuer,
      balance: fromUnits(balance),
      limit: fromUnits(limit),
      is_authorized: (flags & 1) === 1,
    });
  }
  const issuers = assets.flatMap(({ asset }) => {
    const set = flags.get(asset.split(":")[1] ?? "");
    if (set === undefined) return [];
    return [
      { asset, mustApprove: (set & 1) > 0, canFreeze: (set & 2) > 0, canTakeBack: (set & 8) > 0 },
    ];
  });
  return { payees, issuers };
}

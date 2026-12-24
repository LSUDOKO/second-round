import { type Accounts, readAccounts } from "./accounts";
import type { TableFile } from "./file";
import { type Block, blockedBy } from "./receive";

/** XLM, in its smallest unit, that the budget gives for a new trustline. An account gets twice it. */
const TRUSTLINE = 5_000_000n;
/** 0.01 of a token. Helping someone receive less than this can cost more than they get. */
const TINY = 100_000n;

export type Blocked = { asset: string; payTo: string; owed: bigint; block: Block };

/** What a lead should know before the table locks for good. */
export type Safety = {
  payments: number;
  blocked: Blocked[];
  /** People to help, each counted once, and the most XLM that takes. */
  help: { accounts: number; trustlines: number; xlm: bigint; tiny: number };
  issuers: Accounts["issuers"];
};

export const checkSafety = async (table: TableFile) => assess(table, await readAccounts(table));

export function assess({ assets }: Pick<TableFile, "assets">, accounts: Accounts): Safety {
  const blocked = assets.flatMap(({ asset, rows }) =>
    rows.flatMap(({ payTo, owed, prior }) => {
      const block = blockedBy(payTo, asset, owed - prior, accounts.payees.get(payTo));
      return block ? [{ asset, payTo, owed: owed - prior, block }] : [];
    }),
  );
  const fixable = blocked.filter(({ block }) => block === "no account" || block === "no trustline");
  const missing = new Set(
    blocked.filter(({ block }) => block === "no account").map(({ payTo }) => payTo),
  );
  const lines = new Set(
    fixable
      .filter(({ asset }) => asset !== "native")
      .map(({ asset, payTo }) => `${asset} ${payTo}`),
  );
  return {
    payments: assets.reduce((sum, { rows }) => sum + rows.length, 0),
    blocked,
    help: {
      accounts: missing.size,
      trustlines: lines.size,
      xlm: TRUSTLINE * BigInt(2 * missing.size + lines.size),
      tiny: fixable.filter(({ owed }) => owed < TINY).length,
    },
    issuers: accounts.issuers,
  };
}

const REFUSED: Record<Block, string> = {
  "no account": "there is no account. One signature from the owner opens it",
  "no trustline": "there is no trustline for the token. One signature from the owner opens it",
  frozen: "the account is frozen. Only the token's issuer can lift that",
  full: "the trustline limit is too low. Only the owner can raise it",
};

/** The report in words, most urgent first. */
export function warnings({ blocked, help, issuers }: Safety): string[] {
  const code = (asset: string) => asset.split(":")[0];
  const found: string[] = [];
  for (const { asset, mustApprove, canFreeze, canTakeBack } of issuers) {
    if (canTakeBack) {
      found.push(
        `The issuer of ${code(asset)} can take tokens back from anyone, this contract too`,
      );
    }
    if (mustApprove) {
      found.push(`The issuer of ${code(asset)} must approve each holder, this contract too`);
    }
    if (canFreeze) found.push(`The issuer of ${code(asset)} can freeze an account`);
  }
  for (const [block, why] of Object.entries(REFUSED)) {
    const count = blocked.filter((one) => one.block === block).length;
    const payments = count === 1 ? "1 payment" : `${count} payments`;
    if (count) found.push(`${payments} would be refused today, because ${why}`);
  }
  if (help.tiny) {
    found.push(
      `Payments of less than 0.01 that need help to arrive: ${help.tiny}. The help may cost more than they are worth`,
    );
  }
  return found;
}

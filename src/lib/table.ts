import { Address, hash } from "@stellar/stellar-sdk";
import { TableError } from "./amount";

/** One debt. Amounts are in the token's smallest unit. Mirrors `table.rs`. */
export type Row = {
  claimant: string;
  payTo: string;
  owed: bigint;
  /** Already paid before this contract existed. */
  prior: bigint;
  /** What this row needs to reach the share round one gave to others. Paid first. */
  catchUp: bigint;
};

export type Table = { root: Uint8Array; depth: number; owed: bigint; catchUp: bigint };

type Node = { hash: Uint8Array; owed: bigint; catchUp: bigint };

const MAX_DEPTH = 20;
const MAX_SUM = 2n ** 63n - 1n;
const EMPTY: Node = { hash: new Uint8Array(32), owed: 0n, catchUp: 0n };

// This runs in the browser too, so it avoids node:crypto and Buffer.
function concat(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const sha256 = (...parts: Uint8Array[]) => new Uint8Array(hash(concat(parts)));

function amount(value: bigint): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigInt64(0, value);
  return bytes;
}

const address = (text: string) => new Uint8Array(Address.fromString(text).toScVal().toXDR());

const encode = (node: Node) => concat([node.hash, amount(node.owed), amount(node.catchUp)]);

function leaf(row: Row): Node {
  const { claimant, payTo, owed, prior, catchUp } = row;
  if (prior < 0n || owed <= prior || owed > MAX_SUM || catchUp < 0n || catchUp > owed - prior) {
    throw new TableError(`The amounts for ${claimant} do not fit together.`);
  }
  return {
    hash: sha256(
      Uint8Array.of(0),
      address(claimant),
      address(payTo),
      amount(owed),
      amount(prior),
      amount(catchUp),
    ),
    owed: owed - prior,
    catchUp,
  };
}

function join(left: Node, right: Node): Node {
  return {
    hash: sha256(Uint8Array.of(1), encode(left), encode(right)),
    owed: left.owed + right.owed,
    catchUp: left.catchUp + right.catchUp,
  };
}

/** Builds the tree for one asset. `proof(i)` is what the contract needs to accept row `i`. */
export function buildTable(rows: Row[]): { table: Table; proof: (index: number) => Uint8Array } {
  if (rows.length === 0) throw new TableError("A table needs at least one row.");
  const depth = Math.ceil(Math.log2(rows.length));
  if (depth > MAX_DEPTH) throw new TableError(`A table holds at most ${2 ** MAX_DEPTH} rows.`);

  let level = Array.from({ length: 2 ** depth }, (_, i) => {
    const row = rows[i];
    return row ? leaf(row) : EMPTY;
  });
  const levels = [level];
  while (level.length > 1) {
    const below = level;
    level = Array.from({ length: below.length / 2 }, (_, i) =>
      join(below[2 * i] as Node, below[2 * i + 1] as Node),
    );
    levels.push(level);
  }

  const top = level[0] as Node;
  if (top.owed > MAX_SUM)
    throw new TableError("The debts add up to more than a Stellar balance can hold.");
  return {
    table: { root: top.hash, depth, owed: top.owed, catchUp: top.catchUp },
    proof(index) {
      if (!rows[index]) throw new RangeError(`There is no row ${index}`);
      return concat(levels.slice(0, -1).map((nodes, i) => encode(nodes[(index >> i) ^ 1] as Node)));
    },
  };
}

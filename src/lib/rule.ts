import type { Row, Table } from "./table";

const share = (part: bigint, money: bigint, total: bigint) =>
  total === 0n ? 0n : (part * money) / total;

/** What a row should have received once `counted` new money has arrived. Mirrors `rule.rs`. */
export function due(table: Pick<Table, "owed" | "catchUp">, row: Row, counted: bigint): bigint {
  const first = counted < table.catchUp ? counted : table.catchUp;
  return (
    share(row.catchUp, first, table.catchUp) +
    share(row.owed - row.prior - row.catchUp, counted - first, table.owed - table.catchUp)
  );
}

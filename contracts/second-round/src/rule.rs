//! How new money is shared out.
use crate::table::{Row, Table};

/// What a row should have received once `counted` new money has arrived.
///
/// People who were skipped in round one are brought level first. The rest is split in
/// proportion to what is still owed. Rounds down, so payments never pass deposits.
pub fn due(table: &Table, row: &Row, counted: i64) -> i64 {
    let first = counted.min(table.catch_up);
    share(row.catch_up, first, table.catch_up)
        + share(
            row.unpaid() - row.catch_up,
            counted - first,
            table.owed - table.catch_up,
        )
}

/// `floor(part * money / total)`. The inputs fit `i64`, so the product fits `i128`.
fn share(part: i64, money: i64, total: i64) -> i64 {
    if total == 0 {
        return 0;
    }
    (part as i128 * money as i128 / total as i128) as i64
}

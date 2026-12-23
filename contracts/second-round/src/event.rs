use soroban_sdk::{contractevent, Address, BytesN, Vec};

/// A table was published. It locks at `locks_at` unless it changes again.
#[contractevent]
pub struct Published {
    pub file_hash: BytesN<32>,
    pub locks_at: u64,
}

#[contractevent]
pub struct CancelledEvent {}

/// New money was added to a pool. `returned` is what was above the debt.
#[contractevent]
pub struct Counted {
    #[topic]
    pub asset: Address,
    pub amount: i64,
    pub returned: i128,
}

/// One batch of payments. `skipped` lists (row, token error code).
/// There is one event per batch because the network limits event size, and each payment
/// already has the token's own transfer event.
#[contractevent]
pub struct Delivered {
    #[topic]
    pub asset: Address,
    pub paid: i64,
    pub skipped: Vec<(u32, u32)>,
}

/// A payee collected what they were due. `xlm` is what the budget gave them.
#[contractevent]
pub struct Claimed {
    #[topic]
    pub pay_to: Address,
    pub xlm: i64,
}

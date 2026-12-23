#![no_std]
//! Repays a fixed list of people as recovered money arrives in pieces.
//! The rules are in `docs/DESIGN.md`.

#[cfg(test)]
extern crate std;

mod claim;
mod error;
mod event;
mod pay;
mod rule;
mod state;
mod table;
#[cfg(test)]
mod tests;

use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, token::TokenClient, Address, Bytes,
    BytesN, Env, Executable, String, Vec,
};

pub use claim::Claim;
pub use error::RepayError;
use event::{Cancelled, Counted, Delivered, Published};
use pay::{pay, pending, send};
pub use state::{Config, Pool};
use table::STEP;
pub use table::{Row, Table};

const YEAR: u64 = 365 * 24 * 60 * 60;
const MAX_NOTICE: u64 = YEAR;
const MAX_BUDGET_PERIOD: u64 = 10 * YEAR;
/// Every call reads all tables, so the list stays short.
const MAX_ASSETS: u32 = 8;

/// The parts of a repayment that never change.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Setup {
    pub lead: Address,
    pub return_to: Address,
    pub xlm: Address,
    pub notice: u64,
    pub budget_period: u64,
}

/// One asset's table, with any one of its rows to show that the numbers belong together.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Import {
    pub asset: Address,
    pub table: Table,
    pub sample: Row,
    pub proof: Bytes,
}

/// What one `deliver` call did.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Delivery {
    pub paid: i64,
    /// (row, token error code) for each row the token refused.
    pub skipped: Vec<(u32, u32)>,
}

#[contract]
pub struct SecondRound;

#[contractimpl]
impl SecondRound {
    pub fn __constructor(env: Env, setup: Setup, file_hash: BytesN<32>, imports: Vec<Import>) {
        // Otherwise anyone could publish a table under a known team's name.
        setup.lead.require_auth();
        let periods_ok = (1..=MAX_NOTICE).contains(&setup.notice)
            && (1..=MAX_BUDGET_PERIOD).contains(&setup.budget_period);
        // No other Stellar asset can have this name: theirs is always "CODE:ISSUER".
        let xlm_ok = is_stellar_asset(&setup.xlm)
            && TokenClient::new(&env, &setup.xlm).name() == String::from_str(&env, "native");
        if !periods_ok || !xlm_ok || imports.is_empty() || imports.len() > MAX_ASSETS {
            panic_with_error!(&env, RepayError::BadConfig)
        }
        let assets = save_tables(&env, imports);
        let config = Config {
            lead: setup.lead,
            return_to: setup.return_to,
            xlm: setup.xlm,
            assets,
            file_hash,
            notice: setup.notice,
            budget_period: setup.budget_period,
            locks_at: 0,
            cancelled: false,
        };
        publish(&env, config);
    }

    /// Replaces every table during the notice period, and restarts the clock. Lead only.
    /// The assets and their order stay the same.
    pub fn replace_table(env: Env, file_hash: BytesN<32>, imports: Vec<Import>) {
        let config = Config::for_lead(&env);
        if save_tables(&env, imports) != config.assets {
            panic_with_error!(&env, RepayError::BadConfig)
        }
        publish(
            &env,
            Config {
                file_hash,
                ..config
            },
        );
    }

    /// Ends the repayment for good during the notice period. Lead only.
    pub fn cancel(env: Env) {
        let config = Config::for_lead(&env);
        Config {
            cancelled: true,
            ..config
        }
        .save(&env);
        Cancelled {}.publish(&env);
    }

    /// Adds money. Takes at most what is still owed, and returns what it took.
    pub fn deposit(env: Env, from: Address, asset: Address, amount: i64) -> i64 {
        from.require_auth();
        Config::locked(&env);
        let (table, mut pool) = state::load_asset(&env, &asset);
        let taken = amount.min(table.owed - pool.counted);
        if taken <= 0 {
            panic_with_error!(&env, RepayError::NothingToTake)
        }
        let here = env.current_contract_address();
        TokenClient::new(&env, &asset).transfer(&from, &here, &(taken as i128));
        pool.counted += taken;
        state::save_pool(&env, &asset, &pool);
        Counted {
            asset,
            amount: taken,
            returned: 0,
        }
        .publish(&env);
        taken
    }

    /// Recognises tokens that were sent straight to this address, and returns how many joined
    /// the pool or the XLM budget. Money nobody is owed goes to the return address.
    pub fn count(env: Env, asset: Address) -> i64 {
        let held = TokenClient::new(&env, &asset).balance(&env.current_contract_address());
        let config = Config::load(&env);
        if config.cancelled {
            return_all(&env, &config, asset, held);
            return 0;
        }
        Config::locked(&env);
        let reserved = if asset == config.xlm {
            state::budget(&env)
        } else {
            0
        };
        if asset == config.xlm && !config.assets.contains(&asset) {
            return count_budget(&env, &config, held - reserved as i128);
        }

        let (table, mut pool) = state::load_asset(&env, &asset);
        let new = held - (pool.counted - pool.delivered) as i128 - reserved as i128;
        if new <= 0 {
            panic_with_error!(&env, RepayError::NothingToTake)
        }
        let taken = new.min((table.owed - pool.counted) as i128) as i64;
        pool.counted += taken;
        state::save_pool(&env, &asset, &pool);
        // If the return address cannot receive, the rest waits. It never blocks the payees.
        let above = new - taken as i128;
        let sent = above > 0 && send(&env, &asset, &config.return_to, above).is_ok();
        if taken == 0 && !sent {
            panic_with_error!(&env, RepayError::NothingToTake)
        }
        let returned = if sent { above } else { 0 };
        Counted {
            asset,
            amount: taken,
            returned,
        }
        .publish(&env);
        taken
    }

    /// Sends each row what it is due. Anyone can call this. A bad proof stops the batch.
    /// A refused transfer skips that row, which stays payable.
    pub fn deliver(env: Env, asset: Address, rows: Vec<Row>, proofs: Bytes) -> Delivery {
        Config::locked(&env);
        let (table, mut pool) = state::load_asset(&env, &asset);
        let proof_size = table.depth * STEP;
        if proofs.len() != rows.len() * proof_size {
            panic_with_error!(&env, RepayError::BadProof)
        }
        let mut paid = 0;
        let mut skipped = Vec::new(&env);
        for (i, row) in rows.iter().enumerate() {
            let start = i as u32 * proof_size;
            table.verify(&env, &row, &proofs.slice(start..start + proof_size));
            let amount = pending(&env, &asset, &table, &row, pool.counted);
            if amount == 0 {
                continue;
            }
            match pay(&env, &asset, &row, amount) {
                Ok(()) => paid += amount,
                Err(code) => skipped.push_back((row.index, code)),
            }
        }
        pool.delivered += paid;
        state::save_pool(&env, &asset, &pool);
        Delivered {
            asset,
            paid,
            skipped: skipped.clone(),
        }
        .publish(&env);
        Delivery { paid, skipped }
    }

    /// Pays every listed row to `pay_to`, opening the account and trustlines it needs.
    /// `pay_to` signs and anyone can send it. All or nothing, except that rows with nothing due
    /// are passed over. `max_xlm` limits the budget used, and the result is what was used.
    pub fn claim(env: Env, pay_to: Address, claims: Vec<Claim>, max_xlm: i64) -> i64 {
        claim::claim(&env, pay_to, claims, max_xlm)
    }

    /// Adds XLM that opens accounts and trustlines for payees.
    pub fn top_up(env: Env, from: Address, amount: i64) {
        from.require_auth();
        let config = Config::locked(&env);
        if !config.budget_is_open(&env) {
            panic_with_error!(&env, RepayError::BudgetClosed)
        }
        if amount <= 0 {
            panic_with_error!(&env, RepayError::NothingToTake)
        }
        let here = env.current_contract_address();
        TokenClient::new(&env, &config.xlm).transfer(&from, &here, &(amount as i128));
        state::save_budget(&env, state::budget(&env) + amount);
    }

    /// Sends unused budget to the return address once its period is over. Anyone can call it.
    pub fn end_budget(env: Env) {
        let config = Config::locked(&env);
        if config.budget_is_open(&env) {
            panic_with_error!(&env, RepayError::BudgetOpen)
        }
        let left = state::budget(&env);
        if left == 0 {
            panic_with_error!(&env, RepayError::NothingToTake)
        }
        if send(&env, &config.xlm, &config.return_to, left as i128).is_err() {
            panic_with_error!(&env, RepayError::TokenRefused)
        }
        state::save_budget(&env, 0);
    }

    pub fn config(env: Env) -> Config {
        Config::load(&env)
    }

    pub fn asset(env: Env, asset: Address) -> (Table, Pool) {
        state::load_asset(&env, &asset)
    }

    /// XLM left for account and trustline reserves.
    pub fn budget(env: Env) -> i64 {
        state::budget(&env)
    }

    /// What this contract has sent to a row so far.
    pub fn paid(env: Env, asset: Address, row: u32) -> i64 {
        state::paid(&env, &asset, row)
    }
}

fn is_stellar_asset(asset: &Address) -> bool {
    asset.executable() == Some(Executable::StellarAsset)
}

fn save_tables(env: &Env, imports: Vec<Import>) -> Vec<Address> {
    let mut assets = Vec::new(env);
    for import in imports {
        if !is_stellar_asset(&import.asset) {
            panic_with_error!(env, RepayError::NotStellarAsset)
        }
        if assets.contains(&import.asset) {
            panic_with_error!(env, RepayError::BadConfig)
        }
        import.table.verify(env, &import.sample, &import.proof);
        state::save_table(env, &import.asset, &import.table);
        assets.push_back(import.asset);
    }
    assets
}

fn publish(env: &Env, mut config: Config) {
    config.locks_at = env.ledger().timestamp() + config.notice;
    config.save(env);
    Published {
        file_hash: config.file_hash,
        locks_at: config.locks_at,
    }
    .publish(env);
}

/// XLM that is not being repaid can only be meant for the budget.
fn count_budget(env: &Env, config: &Config, new: i128) -> i64 {
    if new <= 0 {
        panic_with_error!(env, RepayError::NothingToTake)
    }
    if config.budget_is_open(env) {
        // All XLM in existence fits an i64.
        state::save_budget(env, state::budget(env) + new as i64);
        return new as i64;
    }
    return_all(env, config, config.xlm.clone(), new);
    0
}

fn return_all(env: &Env, config: &Config, asset: Address, amount: i128) {
    if amount <= 0 {
        panic_with_error!(env, RepayError::NothingToTake)
    }
    if send(env, &asset, &config.return_to, amount).is_err() {
        panic_with_error!(env, RepayError::TokenRefused)
    }
    Counted {
        asset,
        amount: 0,
        returned: amount,
    }
    .publish(env);
}

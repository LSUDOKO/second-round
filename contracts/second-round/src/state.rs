//! What the contract stores, and how long it keeps it.
use soroban_sdk::{contracttype, panic_with_error, Address, BytesN, Env, IntoVal, Val, Vec};

use crate::{table::Table, RepayError};

const DAY: u32 = 17_280; // ledgers
const KEEP_FOR: u32 = 120 * DAY;
const RENEW_BELOW: u32 = 30 * DAY;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub lead: Address,
    /// Receives unused budget, money above the debt, and money sent to a cancelled contract.
    pub return_to: Address,
    pub xlm: Address,
    /// The repaid assets, in the order given at creation.
    pub assets: Vec<Address>,
    /// SHA-256 of the published table file.
    pub file_hash: BytesN<32>,
    /// Seconds between publishing a table and its lock.
    pub notice: u64,
    /// Seconds after the lock during which the XLM budget helps payees.
    pub budget_period: u64,
    pub locks_at: u64,
    pub cancelled: bool,
}

/// Money for one asset that has arrived since the lock.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Pool {
    pub counted: i64,
    pub delivered: i64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    /// XLM set aside for account and trustline reserves.
    Budget,
    Table(Address),
    Pool(Address),
    /// Sent so far to (asset, row).
    Paid(Address, u32),
    Granted(Grant),
}

/// Help from the XLM budget that each payee can get once.
#[contracttype]
#[derive(Clone)]
pub enum Grant {
    Account(Address),
    /// (asset, payee)
    Trustline(Address, Address),
}

impl Config {
    pub fn load(env: &Env) -> Config {
        // The constructor always writes it.
        env.storage().instance().get(&Key::Config).unwrap()
    }

    pub fn save(&self, env: &Env) {
        env.storage().instance().set(&Key::Config, self);
        keep_instance(env);
    }

    /// The config, if the lead signed and the table can still change.
    pub fn for_lead(env: &Env) -> Config {
        let config = Config::load(env);
        config.lead.require_auth();
        if config.cancelled {
            panic_with_error!(env, RepayError::Cancelled)
        }
        if config.is_past_notice(env) {
            panic_with_error!(env, RepayError::Locked)
        }
        config
    }

    /// The config, if the table is locked and money can move.
    pub fn locked(env: &Env) -> Config {
        let config = Config::load(env);
        if config.cancelled {
            panic_with_error!(env, RepayError::Cancelled)
        }
        if !config.is_past_notice(env) {
            panic_with_error!(env, RepayError::NotLocked)
        }
        keep_instance(env);
        config
    }

    fn is_past_notice(&self, env: &Env) -> bool {
        env.ledger().timestamp() >= self.locks_at
    }

    pub fn budget_is_open(&self, env: &Env) -> bool {
        env.ledger().timestamp() < self.locks_at + self.budget_period
    }
}

pub fn save_table(env: &Env, asset: &Address, table: &Table) {
    let key = Key::Table(asset.clone());
    env.storage().instance().set(&key, table);
}

/// The table and pool for a repaid asset.
pub fn load_asset(env: &Env, asset: &Address) -> (Table, Pool) {
    let stored = env.storage().instance();
    let Some(table) = stored.get(&Key::Table(asset.clone())) else {
        panic_with_error!(env, RepayError::NoTable)
    };
    let pool = stored.get(&Key::Pool(asset.clone())).unwrap_or_default();
    (table, pool)
}

pub fn save_pool(env: &Env, asset: &Address, pool: &Pool) {
    let key = Key::Pool(asset.clone());
    env.storage().instance().set(&key, pool);
}

pub fn budget(env: &Env) -> i64 {
    env.storage().instance().get(&Key::Budget).unwrap_or(0)
}

pub fn save_budget(env: &Env, xlm: i64) {
    env.storage().instance().set(&Key::Budget, &xlm);
}

pub fn paid(env: &Env, asset: &Address, row: u32) -> i64 {
    let key = Key::Paid(asset.clone(), row);
    env.storage().persistent().get(&key).unwrap_or(0)
}

pub fn save_paid(env: &Env, asset: &Address, row: u32, total: i64) {
    save_forever(env, &Key::Paid(asset.clone(), row), &total);
}

pub fn is_granted(env: &Env, grant: &Grant) -> bool {
    env.storage().persistent().has(&Key::Granted(grant.clone()))
}

pub fn save_grant(env: &Env, grant: &Grant) {
    save_forever(env, &Key::Granted(grant.clone()), &());
}

/// Persistent entries are archived when they lapse, never deleted, so a paid record cannot
/// be forgotten. Extending it only saves the next caller a restore fee.
fn save_forever(env: &Env, key: &Key, value: &impl IntoVal<Env, Val>) {
    let stored = env.storage().persistent();
    stored.set(key, value);
    stored.extend_ttl(key, RENEW_BELOW, KEEP_FOR);
}

fn keep_instance(env: &Env) {
    let stored = env.storage().instance();
    stored.extend_ttl(RENEW_BELOW, KEEP_FOR);
}

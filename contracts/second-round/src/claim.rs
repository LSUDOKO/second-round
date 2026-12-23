//! One signature that opens what a payee is missing and collects everything they are due.
use soroban_sdk::{
    contracttype, panic_with_error,
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, Env, Vec,
};

use crate::{
    event::Claimed,
    pay::{outcome, pay, pending, send},
    state::{self, Config, Grant},
    table::Row,
    RepayError,
};

/// XLM the network reserves for a trustline. An account reserves twice this.
const RESERVE: i64 = 5_000_000;
/// The token's error when an account has too little spare XLM for a new trustline.
const LOW_RESERVE: u32 = 14;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claim {
    pub asset: Address,
    pub row: Row,
    pub proof: Bytes,
}

/// XLM given to one payee during one claim.
struct Help<'a> {
    env: &'a Env,
    config: &'a Config,
    pay_to: &'a Address,
    available: i64,
    limit: i64,
    given: i64,
}

impl Help<'_> {
    /// Each grant is given once ever, so closing an account and coming back earns nothing.
    fn give(&mut self, grant: Grant, xlm: i64) {
        let env = self.env;
        if state::is_granted(env, &grant) || self.given + xlm > self.available {
            panic_with_error!(env, RepayError::NeedsXlm)
        }
        self.given += xlm;
        if self.given > self.limit {
            panic_with_error!(env, RepayError::OverCap)
        }
        if send(env, &self.config.xlm, self.pay_to, xlm as i128).is_err() {
            panic_with_error!(env, RepayError::TokenRefused)
        }
        state::save_grant(env, &grant);
    }

    /// Opens a trustline with the payee's own XLM, or with the budget if they have too little.
    fn open_trustline(&mut self, asset: &Address) {
        let env = self.env;
        let token = StellarAssetClient::new(env, asset);
        match outcome(token.try_trust(self.pay_to)) {
            Ok(()) => {}
            Err(LOW_RESERVE) => {
                self.give(
                    Grant::Trustline(asset.clone(), self.pay_to.clone()),
                    RESERVE,
                );
                token.trust(self.pay_to);
            }
            Err(_) => panic_with_error!(env, RepayError::TokenRefused),
        }
    }
}

pub fn claim(env: &Env, pay_to: Address, claims: Vec<Claim>, max_xlm: i64) -> i64 {
    let config = Config::locked(env);
    let open = config.budget_is_open(env);
    let mut help = Help {
        env,
        config: &config,
        pay_to: &pay_to,
        available: if open { state::budget(env) } else { 0 },
        limit: max_xlm,
        given: 0,
    };
    if !pay_to.exists() {
        help.give(Grant::Account(pay_to.clone()), 2 * RESERVE);
    }
    // The network can only check a signature for an account that exists.
    pay_to.require_auth();

    let mut paid_any = false;
    for Claim { asset, row, proof } in claims {
        if row.pay_to != pay_to {
            panic_with_error!(env, RepayError::BadRow)
        }
        let (table, mut pool) = state::load_asset(env, &asset);
        table.verify(env, &row, &proof);
        let amount = pending(env, &asset, &table, &row, pool.counted);
        // Someone else may have delivered this row after the payee signed.
        if amount == 0 {
            continue;
        }
        let can_hold = asset == config.xlm
            || outcome(TokenClient::new(env, &asset).try_balance(&pay_to)).is_ok();
        if !can_hold {
            help.open_trustline(&asset);
        }
        if pay(env, &asset, &row, amount).is_err() {
            panic_with_error!(env, RepayError::TokenRefused)
        }
        pool.delivered += amount;
        state::save_pool(env, &asset, &pool);
        paid_any = true;
    }
    // Without this, empty claims from new addresses would drain the budget.
    if !paid_any {
        panic_with_error!(env, RepayError::NothingDue)
    }
    let given = help.given;
    if given > 0 {
        state::save_budget(env, state::budget(env) - given);
    }
    Claimed { pay_to, xlm: given }.publish(env);
    given
}

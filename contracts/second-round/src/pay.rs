//! Token transfers that may be refused.
use soroban_sdk::{token::TokenClient, xdr::ScErrorType, Address, Env, Error, InvokeError};

use crate::{
    rule::due,
    state::{paid, save_paid},
    table::{Row, Table},
};

/// The code reported when a token fails without one of its own.
const UNKNOWN: u32 = 9_000;

/// The outcome of a `try_` call on a token: `Err` holds the token's error code.
pub fn outcome<T, E>(result: Result<Result<T, E>, Result<Error, InvokeError>>) -> Result<(), u32> {
    match result {
        Ok(Ok(_)) => Ok(()),
        Err(Ok(error)) if error.is_type(ScErrorType::Contract) => Err(error.get_code()),
        Err(Err(InvokeError::Contract(code))) => Err(code),
        _ => Err(UNKNOWN),
    }
}

/// Sends tokens from this contract. A refusal changes nothing.
pub fn send(env: &Env, asset: &Address, to: &Address, amount: i128) -> Result<(), u32> {
    let token = TokenClient::new(env, asset);
    outcome(token.try_transfer(&env.current_contract_address(), to, &amount))
}

/// What this contract still has to send to `row`, with `counted` money in the pool.
pub fn pending(env: &Env, asset: &Address, table: &Table, row: &Row, counted: i64) -> i64 {
    due(table, row, counted) - paid(env, asset, row.index)
}

/// Sends `amount` to a verified row, and records it only if the token accepted.
pub fn pay(env: &Env, asset: &Address, row: &Row, amount: i64) -> Result<(), u32> {
    send(env, asset, &row.pay_to, amount as i128)?;
    let total = paid(env, asset, row.index) + amount;
    save_paid(env, asset, row.index, total);
    Ok(())
}

#![no_std]
//! Lets anyone object to a repayment's table before it locks for good.
//!
//! It holds no money and the repayment does not know about it. It only makes sure that an
//! objection comes from the address it names, that it was made in time, and that nobody can
//! delete it. Someone who was left out of the table can object too.

#[cfg(test)]
extern crate std;

#[cfg(test)]
mod tests;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    BytesN, Env, String, Vec,
};

/// The repayment's own types, read from the exact code that the project publishes.
pub mod repayment {
    soroban_sdk::contractimport!(file = "../../deployments/second_round.wasm");
}

const DAY: u32 = 17_280; // ledgers
const KEEP_FOR: u32 = 120 * DAY;
const RENEW_BELOW: u32 = 30 * DAY;
const MAX_TEXT: u32 = 500; // bytes
/// `list` reads this many at a time, to stay below the network's limits.
const PAGE: u32 = 50;

/// The repayment uses 101 and up, and a caller must be able to tell the two apart.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ObjectionError {
    /// The text is empty or too long.
    BadText = 201,
    /// The table is locked, or the repayment was cancelled.
    TooLate = 202,
    /// Nobody made this objection.
    NoObjection = 203,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Objection {
    pub who: Address,
    pub text: String,
    /// The table it is about. The lead can publish a new one, which has another hash.
    pub file_hash: BytesN<32>,
    pub made_at: u64,
    /// What the lead said, or empty.
    pub answer: String,
    pub withdrawn: bool,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    /// How many people objected to this repayment.
    Count(Address),
    /// (repayment, number)
    Objection(Address, u32),
    /// The number of this person's objection: (repayment, who)
    Number(Address, Address),
}

#[contractevent]
pub struct Objected {
    #[topic]
    pub repayment: Address,
    #[topic]
    pub who: Address,
    pub number: u32,
}

#[contractevent]
pub struct Answered {
    #[topic]
    pub repayment: Address,
    #[topic]
    pub who: Address,
    pub number: u32,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub repayment: Address,
    #[topic]
    pub who: Address,
    pub number: u32,
}

#[contract]
pub struct Objections;

#[contractimpl]
impl Objections {
    /// Objects to the table as it is now, and returns the objection's number. Each address has one
    /// objection for each repayment, so a second one replaces the first and its answer.
    pub fn object(env: Env, repayment: Address, who: Address, text: String) -> u32 {
        who.require_auth();
        check_text(&env, &text);
        let config = repayment::Client::new(&env, &repayment).config();
        let now = env.ledger().timestamp();
        if config.cancelled || now >= config.locks_at {
            panic_with_error!(&env, ObjectionError::TooLate)
        }
        let mine = Key::Number(repayment.clone(), who.clone());
        let number = load(&env, &mine).unwrap_or_else(|| {
            let count = Key::Count(repayment.clone());
            let next: u32 = load(&env, &count).unwrap_or(0);
            save(&env, &count, &(next + 1));
            next
        });
        save(&env, &mine, &number);
        let objection = Objection {
            who: who.clone(),
            text,
            file_hash: config.file_hash,
            made_at: now,
            answer: String::from_str(&env, ""),
            withdrawn: false,
        };
        save(&env, &Key::Objection(repayment.clone(), number), &objection);
        Objected {
            repayment,
            who,
            number,
        }
        .publish(&env);
        number
    }

    /// Says that the objection is settled. The text stays, because others may have read it.
    pub fn withdraw(env: Env, repayment: Address, who: Address) {
        who.require_auth();
        let mine = Key::Number(repayment.clone(), who.clone());
        let Some(number) = load(&env, &mine) else {
            panic_with_error!(&env, ObjectionError::NoObjection)
        };
        let (key, mut objection) = find(&env, &repayment, number);
        objection.withdrawn = true;
        save(&env, &key, &objection);
        Withdrawn {
            repayment,
            who,
            number,
        }
        .publish(&env);
    }

    /// Replies to an objection, also after the lock. Only the repayment's lead can do this.
    pub fn answer(env: Env, repayment: Address, number: u32, text: String) {
        let config = repayment::Client::new(&env, &repayment).config();
        config.lead.require_auth();
        check_text(&env, &text);
        let (key, mut objection) = find(&env, &repayment, number);
        objection.answer = text;
        save(&env, &key, &objection);
        Answered {
            repayment,
            who: objection.who,
            number,
        }
        .publish(&env);
    }

    pub fn count(env: Env, repayment: Address) -> u32 {
        load(&env, &Key::Count(repayment)).unwrap_or(0)
    }

    /// Up to 50 objections, oldest first, beginning with number `start`.
    pub fn list(env: Env, repayment: Address, start: u32) -> Vec<Objection> {
        let end = Self::count(env.clone(), repayment.clone()).min(start.saturating_add(PAGE));
        let mut found = Vec::new(&env);
        for number in start..end {
            found.push_back(find(&env, &repayment, number).1);
        }
        found
    }
}

fn check_text(env: &Env, text: &String) {
    if text.is_empty() || text.len() > MAX_TEXT {
        panic_with_error!(env, ObjectionError::BadText)
    }
}

fn find(env: &Env, repayment: &Address, number: u32) -> (Key, Objection) {
    let key = Key::Objection(repayment.clone(), number);
    match load(env, &key) {
        Some(objection) => (key, objection),
        None => panic_with_error!(env, ObjectionError::NoObjection),
    }
}

fn load<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key) -> Option<T> {
    env.storage().persistent().get(key)
}

fn save<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &T) {
    let storage = env.storage();
    storage.persistent().set(key, value);
    storage.persistent().extend_ttl(key, RENEW_BELOW, KEEP_FOR);
    storage.instance().extend_ttl(RENEW_BELOW, KEEP_FOR);
}

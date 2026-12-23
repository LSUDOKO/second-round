use soroban_sdk::{testutils::Address as _, token::TokenClient, vec, Address, Env, Vec as HostVec};
use std::{slice::from_ref, vec::Vec};

use super::world::{
    account_address, native_xlm, new_asset, new_env, open_account, rows, World, BUDGET_PERIOD, XLM,
};
use crate::{
    state::{is_granted, save_grant, Grant},
    Claim, RepayError, Row,
};

const HALF: i64 = XLM / 2;

macro_rules! refused {
    ($call:expr, $error:ident) => {
        assert_eq!(
            $call.err().map(|e| e.unwrap()),
            Some(RepayError::$error.into())
        )
    };
}

/// One person per account number, each owed 100. The pool is full, and the budget holds `budget`.
fn world_of<'a>(env: Env, people: &[Address], budget: i64) -> World<'a> {
    let debts = std::vec![(100, 0, 0); people.len()];
    let world = World::with_rows(env, rows(people, &debts)).locked();
    world.deposit(100 * people.len() as i64);
    if budget > 0 {
        let giver = open_account(&world.env, 99, 100 * XLM);
        world.contract.top_up(&giver, &budget);
    }
    world
}

impl World<'_> {
    pub fn claims(&self, indexes: &[usize]) -> HostVec<Claim> {
        let claims: Vec<Claim> = indexes
            .iter()
            .map(|&i| Claim {
                asset: self.asset.clone(),
                row: self.tree.rows[i].clone(),
                proof: self.tree.proof(&self.env, i),
            })
            .collect();
        HostVec::from_slice(&self.env, &claims)
    }

    fn xlm_of(&self, who: &Address) -> i64 {
        TokenClient::new(&self.env, &self.xlm).balance(who) as i64
    }
}

#[test]
fn a_person_with_no_account_collects_with_one_call() {
    let env = new_env();
    let person = account_address(&env, 1);
    let world = world_of(env, from_ref(&person), 5 * XLM);

    let given = world
        .contract
        .claim(&person, &world.claims(&[0]), &(2 * XLM));
    assert_eq!(given, XLM + HALF);
    assert_eq!(world.balance(&person), 100);
    assert_eq!(world.xlm_of(&person), XLM + HALF);
    assert_eq!(world.contract.budget(), 5 * XLM - given);
}

#[test]
fn a_person_with_spare_xlm_uses_their_own() {
    let env = new_env();
    let person = open_account(&env, 1, 10 * XLM);
    let world = world_of(env, from_ref(&person), 5 * XLM);
    assert_eq!(world.contract.claim(&person, &world.claims(&[0]), &0), 0);
    assert_eq!(world.balance(&person), 100);
    assert_eq!(world.contract.budget(), 5 * XLM);
}

#[test]
fn a_claim_that_pays_nothing_gets_no_xlm() {
    let env = new_env();
    let person = account_address(&env, 1);
    let world = world_of(env, from_ref(&person), 5 * XLM);
    let stranger = account_address(&world.env, 7);

    refused!(
        world.contract.try_claim(&stranger, &vec![&world.env], &XLM),
        NothingDue
    );
    refused!(
        world
            .contract
            .try_claim(&stranger, &world.claims(&[0]), &XLM),
        BadRow
    );
    assert!(!stranger.exists());

    world
        .contract
        .claim(&person, &world.claims(&[0]), &(2 * XLM));
    refused!(
        world.contract.try_claim(&person, &world.claims(&[0]), &XLM),
        NothingDue
    );
    assert_eq!(world.contract.budget(), 5 * XLM - XLM - HALF);
}

#[test]
fn a_row_delivered_first_does_not_spoil_the_claim() {
    let env = new_env();
    let person = open_account(&env, 1, 10 * XLM);
    let world = world_of(env, &[person.clone(), person.clone()], 0);
    let signed = world.claims(&[0, 1]);
    soroban_sdk::token::StellarAssetClient::new(&world.env, &world.asset).trust(&person);

    world.deliver(&[0]);
    world.contract.claim(&person, &signed, &0);
    assert_eq!(world.balance(&person), 200);
}

#[test]
fn a_forged_or_repeated_row_pays_once() {
    let env = new_env();
    let person = account_address(&env, 1);
    let world = world_of(
        env,
        &[person.clone(), Address::generate(&new_env())],
        5 * XLM,
    );
    let good = world.claims(&[0]).get(0).unwrap();
    let forged = Claim {
        row: Row {
            owed: 200,
            ..good.row.clone()
        },
        ..good.clone()
    };
    let limit = 2 * XLM;

    refused!(
        world
            .contract
            .try_claim(&person, &vec![&world.env, forged], &limit),
        BadProof
    );
    let twice = vec![&world.env, good.clone(), good];
    world.contract.claim(&person, &twice, &limit);
    assert_eq!(world.balance(&person), 100);
}

#[test]
fn the_signer_limits_the_budget_used() {
    let env = new_env();
    let person = account_address(&env, 1);
    let world = world_of(env, from_ref(&person), 5 * XLM);
    refused!(
        world.contract.try_claim(&person, &world.claims(&[0]), &XLM),
        OverCap
    );
    assert_eq!(world.contract.budget(), 5 * XLM);
}

#[test]
fn without_a_budget_the_payee_brings_their_own_xlm() {
    for budget_ended in [false, true] {
        let env = new_env();
        let person = account_address(&env, 1);
        let world = world_of(
            env,
            from_ref(&person),
            if budget_ended { 5 * XLM } else { XLM },
        );
        if budget_ended {
            world.pass(BUDGET_PERIOD);
        }
        // An empty budget and one that ended look the same to the payee.
        let claim = || {
            world
                .contract
                .try_claim(&person, &world.claims(&[0]), &(2 * XLM))
        };
        refused!(claim(), NeedsXlm);

        open_account(&world.env, 1, 2 * XLM);
        assert_eq!(claim(), Ok(Ok(0)));
        assert_eq!(world.balance(&person), 100);
    }
}

#[test]
fn one_claim_collects_several_assets() {
    let env = new_env();
    let person = account_address(&env, 1);
    let (xlm, asset) = (native_xlm(&env), new_asset(&env));
    let debts = rows(
        &[person.clone(), person.clone()],
        &[(100, 0, 0), (30, 0, 0)],
    );
    let world = World::build(env, xlm, asset, debts).locked();
    world.deposit(130);
    let giver = open_account(&world.env, 99, 100 * XLM);
    world.contract.top_up(&giver, &(5 * XLM));

    let given = world
        .contract
        .claim(&person, &world.claims(&[0, 1]), &(2 * XLM));
    assert_eq!(given, XLM + HALF, "one trustline is paid for once");
    assert_eq!(world.balance(&person), 130);
}

#[test]
fn a_payee_that_is_a_contract_needs_no_help() {
    let env = new_env();
    let vault = env.register(super::world::Vault, ());
    let world = world_of(env, from_ref(&vault), 5 * XLM);
    assert_eq!(world.contract.claim(&vault, &world.claims(&[0]), &0), 0);
    assert_eq!(world.balance(&vault), 100);
}

#[test]
fn each_grant_is_given_once_ever() {
    let env = new_env();
    let (person, returning) = (account_address(&env, 1), account_address(&env, 2));
    let world = world_of(env, &[person.clone(), returning.clone()], 5 * XLM);
    let here = &world.contract.address;
    let claim = |who, row| {
        let claims = world.claims(&[row]);
        world.contract.try_claim(who, &claims, &(2 * XLM))
    };

    // Collecting records both grants.
    assert_eq!(claim(&person, 0), Ok(Ok(XLM + HALF)));
    let trustline = Grant::Trustline(world.asset.clone(), person.clone());
    world.env.as_contract(here, || {
        assert!(is_granted(&world.env, &Grant::Account(person.clone())));
        assert!(is_granted(&world.env, &trustline));
        // `returning` stands for someone who was helped before and then closed the account.
        save_grant(&world.env, &Grant::Account(returning.clone()));
    });
    refused!(claim(&returning, 1), NeedsXlm);
}

use soroban_sdk::{
    testutils::{Address as _, Events as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Event as _,
};
use std::{slice::from_ref, vec::Vec};

use super::{
    tree::Tree,
    world::{
        file_hash, import, native_xlm, new_asset, new_env, open_account, rows, Factory,
        FactoryClient, World, AMOUNTS, BUDGET_PERIOD, NOTICE, XLM,
    },
};
use crate::{event::Delivered, Import, RepayError, SecondRound, Setup, Table};

/// Asserts that a `try_` call failed with this contract's own error.
macro_rules! refused {
    ($call:expr, $error:ident) => {
        assert_eq!(
            $call.err().map(|e| e.unwrap()),
            Some(RepayError::$error.into())
        )
    };
}

#[test]
fn two_rounds_pay_everyone_their_share_then_everything() {
    let world = World::new().locked();
    assert_eq!(world.deposit(155), 155);
    // The catch-up total is 155: only skipped people are paid.
    world.deliver(&world.everyone());
    assert_eq!(world.balances(), [0, 2, 133, 0, 0, 20]);

    let rest = world.tree.table.owed - 155;
    assert_eq!(world.deposit(rest), rest);
    world.deliver(&world.everyone());
    assert_eq!(world.balances(), [600, 7, 333, 54, 3000, 50]);
    assert_eq!(world.deliver(&world.everyone()), 0, "nobody is paid twice");
    assert_eq!(world.balance(&world.contract.address), 0);
}

#[test]
fn deposits_and_deliveries_end_the_same_in_any_order() {
    let at_once = World::new().locked();
    at_once.deposit(1_234);
    at_once.deliver(&at_once.everyone());

    let in_pieces = World::new().locked();
    for (amount, row) in [(1, 5), (99, 2), (400, 0), (34, 2), (700, 4)] {
        in_pieces.deposit(amount);
        in_pieces.deliver(&[row, row]);
    }
    in_pieces.deliver(&[5, 4, 3, 2, 1, 0]);
    assert_eq!(in_pieces.balances(), at_once.balances());
}

#[test]
fn a_row_that_cannot_receive_does_not_stop_the_others() {
    let env = new_env();
    let people = [
        Address::generate(&env),
        open_account(&env, 1, 10 * XLM),        // no trustline
        super::world::account_address(&env, 2), // no account
        Address::generate(&env),
    ];
    let world = World::with_rows(env, rows(&people, &[(100, 0, 0); 4])).locked();
    world.deposit(200);

    let paid = world.deliver(&world.everyone());
    let event = Delivered {
        asset: world.asset.clone(),
        paid: 100,
        skipped: vec![&world.env, (1, 13), (2, 13)],
    };
    let events = world
        .env
        .events()
        .all()
        .filter_by_contract(&world.contract.address);
    let expected = event.to_xdr(&world.env, &world.contract.address);
    assert_eq!(events.events(), [expected]);
    assert_eq!(paid, 100);
    assert_eq!(world.contract.paid(&world.asset, &1), 0);

    StellarAssetClient::new(&world.env, &world.asset).trust(&people[1]);
    assert_eq!(world.deliver(&[1]), 50);
    assert_eq!(world.balance(&people[1]), 50);
}

#[test]
fn a_bad_batch_changes_nothing() {
    let world = World::new().locked();
    world.deposit(1_000);
    let (rows, proofs) = world.batch(&[0, 1]);
    let (_, swapped) = world.batch(&[1, 0]);
    let deliver = |proofs| world.contract.try_deliver(&world.asset, &rows, proofs);

    refused!(deliver(&swapped), BadProof);
    refused!(deliver(&proofs.slice(1..)), BadProof);
    assert_eq!(world.balances(), [0; 6]);
}

#[test]
fn the_same_address_can_hold_two_rows() {
    let env = new_env();
    let person = Address::generate(&env);
    let people = [person.clone(), person.clone()];
    let world = World::with_rows(env, rows(&people, &[(100, 0, 0), (50, 0, 0)])).locked();
    world.deposit(150);
    world.deliver(&[0, 1]);
    assert_eq!(world.balance(&person), 150);
}

#[test]
fn a_deposit_takes_only_what_is_owed() {
    let world = World::new().locked();
    let owed = world.tree.table.owed;
    let from = Address::generate(&world.env);
    world.mint(&from, owed + 500);

    let deposit = |amount: i64| world.contract.try_deposit(&from, &world.asset, &amount);
    refused!(deposit(0), NothingToTake);
    refused!(deposit(-5), NothingToTake);
    assert_eq!(deposit(owed + 500), Ok(Ok(owed)));
    assert_eq!(world.balance(&from), 500);
    refused!(deposit(500), NothingToTake);
}

#[test]
fn tokens_sent_straight_to_the_contract_are_counted() {
    let world = World::new();
    let (here, owed) = (world.contract.address.clone(), world.tree.table.owed);
    let count = || world.contract.try_count(&world.asset);

    world.mint(&here, 100);
    refused!(count(), NotLocked);
    world.pass(NOTICE);
    assert_eq!(count(), Ok(Ok(100)));
    refused!(count(), NothingToTake);

    world.deliver(&world.everyone());
    world.mint(&here, owed);
    assert_eq!(count(), Ok(Ok(owed - 100)));
    assert_eq!(
        world.balance(&world.return_to),
        100,
        "money above the debt goes back"
    );
    world.deliver(&world.everyone());
    assert_eq!(world.balances(), [600, 7, 333, 54, 3000, 50]);
}

#[test]
fn a_blocked_return_address_never_blocks_payees() {
    let world = World::new().locked();
    let token = StellarAssetClient::new(&world.env, &world.asset);
    let owed = world.tree.table.owed;
    token.set_authorized(&world.return_to, &false);
    world.mint(&world.contract.address, owed + 40);

    assert_eq!(world.contract.count(&world.asset), owed);
    refused!(world.contract.try_count(&world.asset), NothingToTake);
    world.deliver(&world.everyone());
    assert_eq!(world.balances(), [600, 7, 333, 54, 3000, 50]);

    token.set_authorized(&world.return_to, &true);
    assert_eq!(world.contract.count(&world.asset), 0);
    assert_eq!(world.balance(&world.return_to), 40);
}

#[test]
fn a_new_table_restarts_the_clock_and_then_locks() {
    let world = World::new();
    let first = world.contract.config();
    world.pass(NOTICE - 1);
    let same = world.with_table(world.tree.table.clone());
    world
        .contract
        .replace_table(&file_hash(&world.env, 2), &same);

    let config = world.contract.config();
    assert_eq!(config.locks_at, first.locks_at + NOTICE - 1);
    assert_eq!(config.file_hash, file_hash(&world.env, 2));
    world.pass(NOTICE - 1);
    let from = Address::generate(&world.env);
    refused!(
        world.contract.try_deposit(&from, &world.asset, &1),
        NotLocked
    );
    refused!(world.contract.try_top_up(&from, &1), NotLocked);
    let (rows, proofs) = world.batch(&[0]);
    refused!(
        world.contract.try_deliver(&world.asset, &rows, &proofs),
        NotLocked
    );

    world.pass(1);
    refused!(
        world
            .contract
            .try_replace_table(&file_hash(&world.env, 3), &same),
        Locked
    );
    refused!(world.contract.try_cancel(), Locked);
}

#[test]
fn only_the_lead_can_change_or_cancel() {
    let world = World::new();
    let same = world.with_table(world.tree.table.clone());
    world.env.set_auths(&[]);
    assert!(world
        .contract
        .try_replace_table(&file_hash(&world.env, 2), &same)
        .is_err());
    assert!(world.contract.try_cancel().is_err());

    world.env.mock_all_auths();
    world.contract.cancel();
    assert_eq!(world.env.auths()[0].0, world.lead);
}

#[test]
fn a_cancelled_repayment_only_gives_money_back() {
    let world = World::new();
    world.mint(&world.contract.address, 70);
    world.contract.cancel();
    world.pass(NOTICE);

    assert_eq!(world.contract.count(&world.asset), 0);
    assert_eq!(world.balance(&world.return_to), 70);
    refused!(world.contract.try_count(&world.asset), NothingToTake);
    refused!(world.contract.try_cancel(), Cancelled);
    let from = Address::generate(&world.env);
    refused!(
        world.contract.try_deposit(&from, &world.asset, &1),
        Cancelled
    );
}

#[test]
fn a_replacement_keeps_the_same_assets() {
    let world = World::new();
    let hash = file_hash(&world.env, 2);
    let replace =
        |imports: soroban_sdk::Vec<Import>| world.contract.try_replace_table(&hash, &imports);
    let other = import(&world.env, &new_asset(&world.env), &world.tree, 0);
    let same = import(&world.env, &world.asset, &world.tree, 0);

    refused!(replace(vec![&world.env]), BadConfig);
    refused!(replace(vec![&world.env, other.clone()]), BadConfig);
    refused!(replace(vec![&world.env, same.clone(), other]), BadConfig);
    refused!(replace(vec![&world.env, same.clone(), same]), BadConfig);

    let mistyped = Table {
        owed: world.tree.table.owed + 1,
        ..world.tree.table.clone()
    };
    refused!(replace(world.with_table(mistyped)), BadProof);
}

#[test]
fn a_wrong_setup_is_refused() {
    let env = new_env();
    let (xlm, asset) = (native_xlm(&env), new_asset(&env));
    let person = Address::generate(&env);
    let tree = Tree::new(&env, rows(from_ref(&person), &[(5, 0, 0)]));
    let good = Setup {
        lead: person.clone(),
        return_to: person.clone(),
        xlm,
        notice: NOTICE,
        budget_period: BUDGET_PERIOD,
    };
    let creates = |setup: Setup, imports: Vec<Address>| {
        let imports: Vec<_> = imports.iter().map(|a| import(&env, a, &tree, 0)).collect();
        let args = (
            setup,
            file_hash(&env, 1),
            soroban_sdk::Vec::from_slice(&env, &imports),
        );
        let create = std::panic::AssertUnwindSafe(|| env.register(SecondRound, args));
        std::panic::catch_unwind(create).is_ok()
    };
    let one = || Vec::from([asset.clone()]);

    assert!(creates(good.clone(), one()));
    assert!(!creates(
        Setup {
            notice: 0,
            ..good.clone()
        },
        one()
    ));
    assert!(!creates(
        Setup {
            notice: u64::MAX,
            ..good.clone()
        },
        one()
    ));
    assert!(!creates(
        Setup {
            budget_period: 0,
            ..good.clone()
        },
        one()
    ));
    assert!(!creates(
        Setup {
            budget_period: u64::MAX,
            ..good.clone()
        },
        one()
    ));
    assert!(!creates(
        Setup {
            xlm: asset.clone(),
            ..good.clone()
        },
        one()
    ));
    assert!(!creates(good.clone(), Vec::new()));
    assert!(!creates(
        good.clone(),
        Vec::from([asset.clone(), asset.clone()])
    ));
    assert!(!creates(
        good.clone(),
        (0..9).map(|_| new_asset(&env)).collect()
    ));
    // A contract that is not a Stellar asset.
    let other = env.register(SecondRound, {
        let imports = vec![&env, import(&env, &asset, &tree, 0)];
        (good.clone(), file_hash(&env, 1), imports)
    });
    assert!(!creates(good, Vec::from([other])));
}

#[test]
fn the_budget_is_xlm_and_ends_on_time() {
    let world = World::new().locked();
    let giver = open_account(&world.env, 9, 100 * XLM);
    let native = TokenClient::new(&world.env, &world.xlm);
    let here = world.contract.address.clone();

    refused!(world.contract.try_top_up(&giver, &0), NothingToTake);
    world.contract.top_up(&giver, &XLM);
    native.transfer(&giver, &here, &(2 * XLM as i128));
    assert_eq!(world.contract.count(&world.xlm), 2 * XLM);
    assert_eq!(world.contract.budget(), 3 * XLM);
    refused!(world.contract.try_end_budget(), BudgetOpen);

    world.pass(BUDGET_PERIOD);
    refused!(world.contract.try_top_up(&giver, &XLM), BudgetClosed);
    world.contract.end_budget();
    assert_eq!(native.balance(&world.return_to), 3 * XLM as i128);
    refused!(world.contract.try_end_budget(), NothingToTake);
    // Later XLM has no use here, so it goes back too.
    native.transfer(&giver, &here, &(XLM as i128));
    assert_eq!(world.contract.count(&world.xlm), 0);
    assert_eq!(native.balance(&world.return_to), 4 * XLM as i128);
}

#[test]
fn an_xlm_repayment_and_the_budget_stay_apart() {
    let env = new_env();
    let person = Address::generate(&env);
    let xlm = native_xlm(&env);
    let debts = rows(from_ref(&person), &[(5 * XLM, 0, 0)]);
    let world = World::build(env, xlm.clone(), xlm, debts).locked();
    let giver = open_account(&world.env, 9, 100 * XLM);
    let native = TokenClient::new(&world.env, &world.xlm);

    world.contract.top_up(&giver, &(3 * XLM));
    refused!(world.contract.try_count(&world.xlm), NothingToTake);
    native.transfer(&giver, &world.contract.address, &(2 * XLM as i128));
    assert_eq!(world.contract.count(&world.xlm), 2 * XLM);
    assert_eq!(world.deliver(&[0]), 2 * XLM);
    assert_eq!(world.contract.budget(), 3 * XLM);
    assert_eq!(native.balance(&world.contract.address), 3 * XLM as i128);
}

#[test]
fn an_asset_that_is_not_repaid_is_refused() {
    let world = World::new().locked();
    let other = new_asset(&world.env);
    let from = Address::generate(&world.env);
    refused!(world.contract.try_deposit(&from, &other, &1), NoTable);
    refused!(world.contract.try_count(&other), NoTable);
    assert_eq!(world.tree.rows.len(), AMOUNTS.len());
}

#[test]
fn nobody_can_publish_in_the_name_of_another_lead() {
    let env = new_env();
    let (xlm, asset) = (native_xlm(&env), new_asset(&env));
    let person = Address::generate(&env);
    let tree = Tree::new(&env, rows(from_ref(&person), &[(5, 0, 0)]));
    let setup = Setup {
        lead: Address::generate(&env),
        return_to: person,
        xlm,
        notice: NOTICE,
        budget_period: BUDGET_PERIOD,
    };
    let imports = vec![&env, import(&env, &asset, &tree, 0)];
    let factory = FactoryClient::new(&env, &env.register(Factory, ()));

    env.set_auths(&[]);
    let create = || factory.try_create(&setup, &file_hash(&env, 1), &imports);
    assert!(create().is_err());
    env.mock_all_auths();
    assert!(create().is_ok());
}

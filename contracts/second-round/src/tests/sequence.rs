//! Random calls in random order. The money rules in `docs/DESIGN.md` must hold after each one.
use proptest::prelude::*;
use soroban_sdk::{
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address,
};
use std::{vec, vec::Vec};

use super::world::{account_address, new_env, open_account, rows, World, BUDGET_PERIOD, XLM};
use crate::rule::due;

#[derive(Clone, Debug)]
enum Call {
    Deposit(i64),
    SendTokens(i64),
    SendXlm(i64),
    Count,
    CountXlm,
    Deliver(Vec<usize>),
    Claim(usize),
    EmptyClaim,
    TopUp(i64),
    EndBudget,
    Wait(u64),
}

fn call() -> impl Strategy<Value = Call> {
    let money = || prop_oneof![1..20i64, 1..2_000i64];
    prop_oneof![
        3 => money().prop_map(Call::Deposit),
        2 => money().prop_map(Call::SendTokens),
        1 => (1..2 * XLM).prop_map(Call::SendXlm),
        2 => Just(Call::Count),
        1 => Just(Call::CountXlm),
        4 => prop::collection::vec(0..6usize, 0..8).prop_map(Call::Deliver),
        4 => (0..6usize).prop_map(Call::Claim),
        1 => Just(Call::EmptyClaim),
        2 => (1..3 * XLM).prop_map(Call::TopUp),
        1 => Just(Call::EndBudget),
        1 => (1..BUDGET_PERIOD).prop_map(Call::Wait),
    ]
}

struct Ledger<'a> {
    world: World<'a>,
    giver: Address,
    paid: Vec<i64>,
}

impl Ledger<'_> {
    fn new() -> Self {
        let env = new_env();
        let shared = Address::generate(&env);
        let people = [
            Address::generate(&env),
            open_account(&env, 1, XLM), // no trustline, and no spare XLM for one
            account_address(&env, 2),   // no account
            open_account(&env, 3, 9 * XLM), // no trustline
            shared.clone(),
            shared,
        ];
        let giver = open_account(&env, 99, 1_000_000 * XLM);
        let amounts = super::world::AMOUNTS;
        let world = World::with_rows(env, rows(&people, &amounts)).locked();
        Ledger {
            world,
            giver,
            paid: vec![0; people.len()],
        }
    }

    fn xlm(&self) -> TokenClient<'_> {
        TokenClient::new(&self.world.env, &self.world.xlm)
    }

    /// Refusals are fine here. What matters is what the call leaves behind.
    fn make(&self, call: &Call) {
        let World {
            env,
            contract,
            asset,
            xlm,
            ..
        } = &self.world;
        let here = &contract.address;
        match call {
            Call::Deposit(amount) => {
                let from = Address::generate(env);
                self.world.mint(&from, *amount);
                let _ = contract.try_deposit(&from, asset, amount);
            }
            Call::SendTokens(amount) => self.world.mint(here, *amount),
            Call::SendXlm(amount) => self.xlm().transfer(&self.giver, here, &(*amount as i128)),
            Call::Count => drop(contract.try_count(asset)),
            Call::CountXlm => drop(contract.try_count(xlm)),
            Call::Deliver(indexes) => {
                let (rows, proofs) = self.world.batch(indexes);
                // Never fails: people who cannot receive are skipped.
                contract.deliver(asset, &rows, &proofs);
            }
            Call::Claim(i) => {
                let who = &self.world.tree.rows[*i].pay_to;
                let _ = contract.try_claim(who, &self.world.claims(&[*i]), &(2 * XLM));
            }
            Call::EmptyClaim => {
                let who = Address::generate(env);
                assert!(contract
                    .try_claim(&who, &soroban_sdk::Vec::new(env), &(2 * XLM))
                    .is_err());
            }
            Call::TopUp(amount) => drop(contract.try_top_up(&self.giver, amount)),
            Call::EndBudget => drop(contract.try_end_budget()),
            Call::Wait(seconds) => self.world.pass(*seconds),
        }
    }

    fn check(&mut self) {
        let World {
            contract,
            asset,
            tree,
            ..
        } = &self.world;
        let (table, pool) = contract.asset(asset);
        let here = &contract.address;

        assert!(0 <= pool.delivered && pool.delivered <= pool.counted, "cap");
        assert!(pool.counted <= table.owed, "cap");
        assert!(
            self.world.balance(here) >= pool.counted - pool.delivered,
            "solvency"
        );
        assert!(
            self.xlm().balance(here) >= contract.budget() as i128,
            "budget is held"
        );

        let paid: Vec<i64> = (0..self.paid.len() as u32)
            .map(|i| contract.paid(asset, &i))
            .collect();
        for (i, row) in tree.rows.iter().enumerate() {
            assert!(paid[i] <= due(&table, row, pool.counted), "row bound");
            assert!(paid[i] >= self.paid[i], "a paid record went down");
            let same = tree
                .rows
                .iter()
                .zip(&paid)
                .filter(|(r, _)| r.pay_to == row.pay_to);
            let expected: i64 = same.map(|(_, paid)| paid).sum();
            assert_eq!(self.received(&row.pay_to), expected, "honest record");
        }
        assert_eq!(paid.iter().sum::<i64>(), pool.delivered, "honest record");
        self.paid = paid;

        // One account and one trustline at most, however often they claim.
        let helped = self.xlm();
        assert!(helped.balance(&tree.rows[1].pay_to) <= (XLM + XLM / 2) as i128);
        assert!(helped.balance(&tree.rows[3].pay_to) == 9 * XLM as i128);
        if tree.rows[2].pay_to.exists() {
            assert!(helped.balance(&tree.rows[2].pay_to) <= (XLM + XLM / 2) as i128);
        }
    }

    fn received(&self, who: &Address) -> i64 {
        let token = TokenClient::new(&self.world.env, &self.world.asset);
        // An account without a trustline has no balance to read.
        token
            .try_balance(who)
            .map_or(0, |balance| balance.unwrap() as i64)
    }

    /// However the calls went, full funding lets everyone collect every unit.
    fn finish(&mut self) {
        let World {
            env,
            contract,
            asset,
            tree,
            ..
        } = &self.world;
        self.world.mint(&contract.address, tree.table.owed);
        contract.count(asset);
        for i in 1..=3 {
            let who = open_account(env, i, 100 * XLM);
            StellarAssetClient::new(env, asset).trust(&who);
        }
        self.world.deliver(&self.world.everyone());
        for (i, row) in tree.rows.iter().enumerate() {
            assert_eq!(contract.paid(asset, &(i as u32)), row.unpaid());
        }
        assert_eq!(self.world.balance(&contract.address), 0, "nothing is stuck");
    }
}

/// CI sets SEQUENCES higher than a quick local run needs.
fn cases() -> u32 {
    std::env::var("SEQUENCES").map_or(8, |n| n.parse().unwrap())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(cases()))]
    #[test]
    fn the_money_rules_hold_for_any_sequence(calls in prop::collection::vec(call(), 1..40)) {
        let mut ledger = Ledger::new();
        for call in &calls {
            ledger.make(call);
            ledger.check();
        }
        ledger.finish();
    }
}

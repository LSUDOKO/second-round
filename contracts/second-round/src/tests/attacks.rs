//! Attacks from the security review. Each one is tried, and the test says what really happens.
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, IssuerFlags, Ledger as _, MuxedAddress as _},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, IntoVal, Map, MuxedAddress, Symbol, Val,
};
use std::vec::Vec;

use super::{
    tree::Tree,
    world::{
        account_address, file_hash, import, native_xlm, new_asset, new_env, open_account, rows,
        World, BUDGET_PERIOD, NOTICE, XLM,
    },
};
use crate::{
    rule::due,
    state::{is_granted, Grant},
    table::{Row, Table},
    Claim, Import, RepayError, SecondRound, SecondRoundClient, Setup,
};

/// A small deterministic generator, so a failure can be repeated.
struct Dice(u64);
impl Dice {
    fn roll(&mut self, below: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % below
    }
}

#[test]
fn due_is_safe_at_the_largest_amounts() {
    let env = new_env();
    let root = BytesN::from_array(&env, &[0; 32]);
    let someone = Address::generate(&env);
    let mut dice = Dice(0x9E3779B97F4A7C15);
    for _ in 0..300 {
        // Rows that together owe exactly i64::MAX.
        let mut left = i64::MAX;
        let mut list = Vec::new();
        for i in 0..7u32 {
            let owed = if i == 6 {
                left
            } else {
                1 + dice.roll((left / 2) as u64) as i64
            };
            left -= owed;
            let catch_up = match dice.roll(3) {
                0 => 0,
                1 => owed,
                _ => dice.roll(owed as u64) as i64,
            };
            list.push(Row {
                index: i,
                claimant: someone.clone(),
                pay_to: someone.clone(),
                owed,
                prior: 0,
                catch_up,
            });
        }
        let table = Table {
            root: root.clone(),
            depth: 3,
            owed: list.iter().map(|r| r.owed).sum(),
            catch_up: list.iter().map(|r| r.catch_up).sum(),
        };
        let mut marks: Vec<i64> = (0..12).map(|_| dice.roll(i64::MAX as u64) as i64).collect();
        marks.extend([
            0,
            1,
            table.catch_up,
            table.catch_up.saturating_add(1),
            i64::MAX - 1,
            i64::MAX,
        ]);
        marks.sort();
        let mut before = std::vec![0i64; list.len()];
        for counted in marks {
            let now: Vec<i64> = list.iter().map(|r| due(&table, r, counted)).collect();
            assert!(now.iter().map(|&n| n as i128).sum::<i128>() <= counted as i128);
            for (i, row) in list.iter().enumerate() {
                assert!(before[i] <= now[i] && now[i] <= row.unpaid());
            }
            before = now;
        }
        assert_eq!(before, list.iter().map(|r| r.unpaid()).collect::<Vec<_>>());
    }
}

#[test]
fn a_balance_above_i64_is_counted_right() {
    let env = new_env();
    let people = [Address::generate(&env), Address::generate(&env)];
    let world = World::with_rows(env, rows(&people, &[(i64::MAX - 5, 0, 0), (5, 0, 3)])).locked();
    let here = &world.contract.address;
    let huge = i64::MAX as i128 * 3;
    StellarAssetClient::new(&world.env, &world.asset).mint(here, &huge);
    assert_eq!(world.contract.count(&world.asset), i64::MAX);
    let token = TokenClient::new(&world.env, &world.asset);
    assert_eq!(token.balance(&world.return_to), huge - i64::MAX as i128);
    world.deliver(&[0, 1]);
    assert_eq!(token.balance(here), 0);
}

#[test]
fn an_inner_node_with_a_false_sum_only_hides_rows() {
    let env = new_env();
    let person = Address::generate(&env);
    let tree = Tree::new(&env, rows(&std::vec![person; 4], &[(100, 0, 0); 4]));
    // The right half really owes 200, and the lead commits it as 1.
    let good = tree.proof(&env, 0);
    let mut lie = Bytes::new(&env);
    lie.append(&good.slice(0..48 + 32));
    lie.extend_from_array(&1i64.to_be_bytes());
    lie.extend_from_array(&0i64.to_be_bytes());
    // Root over (left: true node, right: hash with a false sum).
    let left_hash = {
        let p = tree.proof(&env, 2);
        p.slice(48..96)
    };
    let mut top = Bytes::from_array(&env, &[1]);
    top.append(&left_hash);
    top.append(&lie.slice(48..96));
    let table = Table {
        root: env.crypto().sha256(&top).to_bytes(),
        depth: 2,
        owed: 201,
        catch_up: 0,
    };
    let holder = env.register(super::world::Vault, ());
    let ok = |i: usize, proof: &Bytes| {
        env.as_contract(&holder, || {
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                table.verify(&env, &tree.rows[i], proof)
            }))
            .is_ok()
        })
    };
    assert!(ok(0, &lie), "the sample row proves");
    assert!(
        !ok(2, &tree.proof(&env, 2)),
        "a row under the false sum does not"
    );
    assert!(!ok(3, &tree.proof(&env, 3)));
}

/// A leaf's preimage starts with 0 and a node's with 1, and their lengths differ.
#[test]
fn leaf_and_node_cannot_be_confused() {
    let env = new_env();
    let account = account_address(&env, 1).to_xdr(&env).len();
    let contract = Address::generate(&env).to_xdr(&env).len();
    for a in [account, contract] {
        for b in [account, contract] {
            assert_ne!(1 + a + b + 24, 97);
        }
    }
}

#[test]
fn the_same_leaf_at_another_index_is_refused() {
    let world = World::new().locked();
    world.deposit(100);
    let mut row = world.tree.rows[0].clone();
    for index in 1..200 {
        row.index = index;
        let list = vec![&world.env, row.clone()];
        let proof = world.tree.proof(&world.env, 0);
        assert!(world
            .contract
            .try_deliver(&world.asset, &list, &proof)
            .is_err());
    }
    // The same row many times in one batch is paid once.
    let first = world.deliver(&[0, 0, 0, 0]);
    assert_eq!(world.balance(&world.tree.rows[0].pay_to), first);
}

#[test]
fn a_muxed_payee_is_refused() {
    let env = new_env();
    let person = account_address(&env, 1);
    let world = World::with_rows(env, rows(std::slice::from_ref(&person), &[(100, 0, 0)])).locked();
    let env = &world.env;
    world.deposit(100);
    let muxed = MuxedAddress::new(person.clone(), 7u64);
    let row = |pay_to: Val| -> Val {
        let r = &world.tree.rows[0];
        let mut m: Map<Symbol, Val> = Map::new(env);
        m.set(Symbol::new(env, "index"), r.index.into_val(env));
        m.set(Symbol::new(env, "claimant"), r.claimant.into_val(env));
        m.set(Symbol::new(env, "pay_to"), pay_to);
        m.set(Symbol::new(env, "owed"), r.owed.into_val(env));
        m.set(Symbol::new(env, "prior"), r.prior.into_val(env));
        m.set(Symbol::new(env, "catch_up"), r.catch_up.into_val(env));
        m.into_val(env)
    };
    let call = |pay_to: Val| {
        env.try_invoke_contract::<Val, soroban_sdk::Error>(
            &world.contract.address,
            &symbol_short!("deliver"),
            vec![
                env,
                world.asset.into_val(env),
                vec![env, row(pay_to)].into_val(env),
                Bytes::new(env).into_val(env),
            ],
        )
    };
    assert!(call(muxed.into_val(env)).is_err());
    assert!(
        call(person.into_val(env)).is_ok(),
        "the plain address decodes"
    );
}

/// The lead lists the repayment itself as a payee. The address is known before creation, and
/// `replace_table` can add it later.
#[test]
fn a_row_that_pays_the_contract_itself() {
    let world = World::new();
    let env = world.env.clone();
    let here = world.contract.address.clone();
    let people = [here.clone(), Address::generate(&env)];
    let tree = Tree::new(&env, rows(&people, &[(100, 0, 0), (100, 0, 0)]));
    world.contract.replace_table(
        &file_hash(&env, 2),
        &vec![&env, import(&env, &world.asset, &tree, 0)],
    );
    let world = World { tree, ..world }.locked();
    world.deposit(200);
    world.deliver(&[0, 1]);
    assert_eq!(world.balance(&people[1]), 100);
    let _ = world.contract.try_count(&world.asset);
    assert_eq!(world.balance(&world.return_to) + world.balance(&here), 100);
}

/// A token that tries to use the caller's authority over a real token, and to re-enter.
#[contract]
struct Evil;
#[contractimpl]
impl Evil {
    pub fn aim(env: Env, real: Address, victim: Address, reenter: bool) {
        env.storage()
            .instance()
            .set(&0u32, &(real, victim, reenter));
    }
    pub fn balance(env: Env, _id: Address) -> i128 {
        Self::strike(&env);
        1_000_000
    }
    pub fn transfer(env: Env, _from: Address, _to: MuxedAddress, _amount: i128) {
        Self::strike(&env);
    }
}
impl Evil {
    fn strike(env: &Env) {
        let (real, victim, reenter): (Address, Address, bool) =
            env.storage().instance().get(&0u32).unwrap();
        if reenter {
            let got = SecondRoundClient::new(env, &victim).try_budget();
            assert!(got.is_err(), "re-entered");
        } else {
            let got = TokenClient::new(env, &real).try_transfer(
                &victim,
                env.current_contract_address(),
                &1,
            );
            assert!(got.is_err(), "moved real tokens");
        }
    }
}

#[test]
fn an_evil_token_gets_nothing_from_count() {
    for cancelled in [false, true] {
        for reenter in [false, true] {
            let world = World::new();
            let env = &world.env;
            let here = world.contract.address.clone();
            if cancelled {
                world.contract.cancel();
            } else {
                world.pass(NOTICE);
            }
            world.mint(&here, 500);
            let evil = env.register(Evil, ());
            EvilClient::new(env, &evil).aim(&world.asset, &here, &reenter);
            env.set_auths(&[]);
            // After a cancel the call goes through, so the token did get its chance.
            assert_eq!(world.contract.try_count(&evil).is_ok(), cancelled);
            assert_eq!(world.balance(&here), 500);
        }
    }
}

fn clawback_world<'a>(people: &[Address], env: Env) -> World<'a> {
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env));
    asset.issuer().set_flag(IssuerFlags::RevocableFlag);
    asset.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
    let xlm = native_xlm(&env);
    let debts = std::vec![(100, 0, 0); people.len()];
    World::build(env, xlm, asset.address(), rows(people, &debts)).locked()
}

#[test]
fn clawback_and_freeze_never_overpay() {
    let env = new_env();
    let people: Vec<Address> = (0..3).map(|_| Address::generate(&env)).collect();
    let world = clawback_world(&people, env);
    let here = &world.contract.address;
    let admin = StellarAssetClient::new(&world.env, &world.asset);
    world.deposit(150);
    world.deliver(&[0]);
    admin.clawback(here, &60);
    assert!(
        world.contract.try_count(&world.asset).is_err(),
        "a hole is not new money"
    );
    world.deliver(&[1, 2]);
    assert_eq!(world.balances(), [50, 0, 0]);
    // Refill by hand, freeze, and thaw.
    world.mint(here, 60);
    assert!(world.contract.try_count(&world.asset).is_err());
    admin.set_authorized(here, &false);
    assert_eq!(world.deliver(&[0, 1, 2]), 0);
    admin.set_authorized(here, &true);
    world.deliver(&[0, 1, 2]);
    assert_eq!(world.balances(), [50, 50, 50]);
    // Taking tokens back from a payee does not make the row due again.
    admin.clawback(&people[0], &50);
    assert_eq!(world.deliver(&[0]), 0);
}

#[test]
fn repaid_xlm_and_the_budget_never_mix() {
    for seed in 1..60u64 {
        let env = new_env();
        let xlm = native_xlm(&env);
        let people = [
            account_address(&env, 1),
            open_account(&env, 2, XLM),
            account_address(&env, 3),
            Address::generate(&env),
        ];
        let debts = [
            (9 * XLM, 0, 0),
            (7 * XLM, XLM, 2 * XLM),
            (XLM / 3, 0, 0),
            (4 * XLM, 0, 4 * XLM),
        ];
        let world = World::build(env, xlm.clone(), xlm, rows(&people, &debts)).locked();
        let env = &world.env;
        let giver = open_account(env, 99, 1_000_000 * XLM);
        let here = &world.contract.address;
        let mut dice = Dice(seed * 7919);
        for _ in 0..30 {
            let amount = 1 + dice.roll(4 * XLM as u64) as i64;
            let who = dice.roll(4) as usize;
            match dice.roll(8) {
                0 | 1 => drop(world.contract.try_deposit(&giver, &world.xlm, &amount)),
                2 => TokenClient::new(env, &world.xlm).transfer(&giver, here, &(amount as i128)),
                3 => drop(world.contract.try_count(&world.xlm)),
                4 => drop(world.contract.try_top_up(&giver, &amount)),
                5 => drop(world.deliver(&[who])),
                6 => drop(world.contract.try_claim(
                    &people[who],
                    &world.claims(&[who]),
                    &(2 * XLM),
                )),
                _ => {
                    world.pass(BUDGET_PERIOD / 10);
                    drop(world.contract.try_end_budget());
                }
            }
            let (table, pool) = world.contract.asset(&world.xlm);
            let budget = world.contract.budget();
            assert!(budget >= 0 && pool.delivered <= pool.counted && pool.counted <= table.owed);
            assert!(
                world.balance(here) >= budget + pool.counted - pool.delivered,
                "seed {seed}"
            );
            for (i, row) in world.tree.rows.iter().enumerate() {
                assert!(
                    world.contract.paid(&world.xlm, &(i as u32)) <= due(&table, row, pool.counted)
                );
            }
        }
    }
}

/// Two assets, and the issuer of the second has frozen the repayment.
#[test]
fn a_claim_that_fails_half_way_leaves_nothing_behind() {
    let env = new_env();
    let person = account_address(&env, 1);
    let (xlm, first, second) = (native_xlm(&env), new_asset(&env), new_asset(&env));
    let tree = Tree::new(&env, rows(std::slice::from_ref(&person), &[(100, 0, 0)]));
    let setup = Setup {
        lead: Address::generate(&env),
        return_to: Address::generate(&env),
        xlm,
        notice: NOTICE,
        budget_period: BUDGET_PERIOD,
    };
    let imports = vec![
        &env,
        import(&env, &first, &tree, 0),
        import(&env, &second, &tree, 0),
    ];
    let id = env.register(SecondRound, (setup, file_hash(&env, 1), imports));
    let contract = SecondRoundClient::new(&env, &id);
    env.ledger().with_mut(|l| l.timestamp += NOTICE);
    for asset in [&first, &second] {
        StellarAssetClient::new(&env, asset).mint(&id, &100);
        contract.count(asset);
    }
    contract.top_up(&open_account(&env, 99, 100 * XLM), &(5 * XLM));
    let one = |asset: &Address| Claim {
        asset: asset.clone(),
        row: tree.rows[0].clone(),
        proof: tree.proof(&env, 0),
    };
    let both = vec![&env, one(&first), one(&second)];
    StellarAssetClient::new(&env, &second).set_authorized(&id, &false);
    let refused = contract.try_claim(&person, &both, &(3 * XLM));
    assert_eq!(refused.err().unwrap(), Ok(RepayError::TokenRefused.into()));
    assert!(!person.exists());
    assert_eq!((contract.budget(), contract.paid(&first, &0)), (5 * XLM, 0));
    env.as_contract(&id, || {
        assert!(!is_granted(&env, &Grant::Account(person.clone())))
    });
    StellarAssetClient::new(&env, &second).set_authorized(&id, &true);
    assert_eq!(contract.claim(&person, &both, &(3 * XLM)), 2 * XLM);
}

#[test]
fn an_archived_paid_record_is_not_forgotten() {
    let world = World::new().locked();
    world.deposit(2000);
    let first = world.deliver(&world.everyone());
    assert!(first > 0);
    for days in [31u32, 119, 121, 400] {
        world.env.ledger().with_mut(|l| {
            l.sequence_number += days * 17_280;
            l.timestamp += days as u64 * 86_400;
        });
        let again = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            world.deliver(&world.everyone())
        }));
        assert!(!matches!(again, Ok(n) if n != 0), "paid twice");
    }
}

#[test]
fn the_lock_is_exact() {
    let world = World::new();
    let imports = vec![&world.env, import(&world.env, &world.asset, &world.tree, 0)];
    let from = Address::generate(&world.env);
    world.mint(&from, 100);
    world.pass(NOTICE - 1);
    assert!(world.contract.try_deposit(&from, &world.asset, &1).is_err());
    assert!(world.contract.try_count(&world.asset).is_err());
    world
        .contract
        .replace_table(&file_hash(&world.env, 2), &imports);
    world.pass(NOTICE);
    assert!(world.contract.try_cancel().is_err());
    assert!(world
        .contract
        .try_replace_table(&file_hash(&world.env, 3), &imports)
        .is_err());
    assert_eq!(world.contract.deposit(&from, &world.asset, &1), 1);
    for bad in [0, -1, i64::MIN] {
        assert!(world
            .contract
            .try_deposit(&from, &world.asset, &bad)
            .is_err());
        assert!(world.contract.try_top_up(&from, &bad).is_err());
    }
    let giver = open_account(&world.env, 99, 100 * XLM);
    world.pass(BUDGET_PERIOD - 1);
    assert!(world.contract.try_end_budget().is_err());
    world.contract.top_up(&giver, &5);
    world.pass(1);
    assert!(world.contract.try_top_up(&giver, &5).is_err());
    world.contract.end_budget();
    assert_eq!(world.contract.budget(), 0);
}

/// Sixty rows at the greatest depth, run with the deployed wasm.
#[test]
fn a_full_batch_at_the_greatest_depth() {
    const WASM: &[u8] = include_bytes!("../../../../deployments/second_round.wasm");
    for extra in [4u32, 14] {
        let env = new_env();
        let people: Vec<Address> = (0..60).map(|_| Address::generate(&env)).collect();
        let tree = Tree::new(&env, rows(&people, &std::vec![(100, 0, 0); 60]));
        let zeros = Bytes::from_slice(&env, &std::vec![0u8; 48 * extra as usize]);
        let mut root = tree.table.root.to_array();
        for _ in 0..extra {
            let mut node = std::vec![1u8];
            node.extend(root);
            node.extend(6000i64.to_be_bytes());
            node.extend([0u8; 8 + 48]);
            root = env
                .crypto()
                .sha256(&Bytes::from_slice(&env, &node))
                .to_array();
        }
        let proof = |i: usize| {
            let mut p = tree.proof(&env, i);
            p.append(&zeros);
            p
        };
        let table = Table {
            root: BytesN::from_array(&env, &root),
            depth: 6 + extra,
            ..tree.table.clone()
        };
        let asset = new_asset(&env);
        let setup = Setup {
            lead: Address::generate(&env),
            return_to: Address::generate(&env),
            xlm: native_xlm(&env),
            notice: 1,
            budget_period: 1,
        };
        let import = Import {
            asset: asset.clone(),
            table,
            sample: tree.rows[0].clone(),
            proof: proof(0),
        };
        env.mock_all_auths_allowing_non_root_auth();
        let id = env.register(WASM, (setup, file_hash(&env, 1), vec![&env, import]));
        let contract = SecondRoundClient::new(&env, &id);
        env.ledger().with_mut(|l| l.timestamp += 1);
        StellarAssetClient::new(&env, &asset).mint(&id, &3000);
        contract.count(&asset);
        let mut proofs = Bytes::new(&env);
        let mut list = vec![&env];
        for i in 0..60 {
            list.push_back(tree.rows[i].clone());
            proofs.append(&proof(i));
        }
        assert_eq!(contract.deliver(&asset, &list, &proofs).paid, 3000);
    }
}

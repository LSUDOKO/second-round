use soroban_sdk::{testutils::Address as _, vec, Address};
use std::slice::from_ref;

use super::world::{file_hash, import, new_env, rows, World, NOTICE};

/// The other tests sign everything automatically. This one signs nothing, so it notices a
/// missing check.
#[test]
fn nothing_that_needs_a_signature_works_without_one() {
    let env = new_env();
    let person = Address::generate(&env);
    let world = World::with_rows(env, rows(from_ref(&person), &[(100, 0, 0)]));
    let (env, contract) = (&world.env, &world.contract);

    env.set_auths(&[]);
    let imports = vec![env, import(env, &world.asset, &world.tree, 0)];
    assert!(contract.try_cancel().is_err());
    assert!(contract
        .try_replace_table(&file_hash(env, 2), &imports)
        .is_err());

    world.pass(NOTICE);
    env.mock_all_auths();
    world.deposit(60);

    env.set_auths(&[]);
    let own = &contract.address;
    assert!(contract
        .try_claim(&person, &world.claims(&[0]), &0)
        .is_err());
    for from in [&person, own] {
        assert!(contract.try_deposit(from, &world.asset, &1).is_err());
        assert!(contract.try_top_up(from, &1).is_err());
    }
    // Delivery is open to everyone.
    assert_eq!(world.deliver(&[0]), 60);
}

use std::panic::{catch_unwind, AssertUnwindSafe};

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    vec, IntoVal,
};

use super::*;

const LOCKS_AT: u64 = 1_000;

/// Stands in for a repayment. The real one's code gives the type of the answer.
#[contract]
struct Repayment;

#[contractimpl]
impl Repayment {
    pub fn set(env: Env, config: repayment::Config) {
        env.storage()
            .instance()
            .set(&symbol_short!("config"), &config);
    }
    pub fn config(env: Env) -> repayment::Config {
        env.storage()
            .instance()
            .get(&symbol_short!("config"))
            .unwrap()
    }
}

struct World {
    env: Env,
    contract: ObjectionsClient<'static>,
    repayment: Address,
    config: repayment::Config,
}

impl World {
    fn new() -> World {
        let env = Env::default();
        let someone = || Address::generate(&env);
        let config = repayment::Config {
            lead: someone(),
            return_to: someone(),
            xlm: someone(),
            assets: vec![&env, someone()],
            file_hash: BytesN::from_array(&env, &[7; 32]),
            notice: 1,
            budget_period: 1,
            locks_at: LOCKS_AT,
            cancelled: false,
        };
        let repayment = env.register(Repayment, ());
        RepaymentClient::new(&env, &repayment).set(&config);
        let contract = ObjectionsClient::new(&env, &env.register(Objections, ()));
        World {
            env,
            contract,
            repayment,
            config,
        }
    }

    fn publish(&self, config: &repayment::Config) {
        RepaymentClient::new(&self.env, &self.repayment).set(config);
    }

    fn text(&self, text: &str) -> String {
        String::from_str(&self.env, text)
    }

    fn object(&self, who: &Address, text: &str) -> Result<u32, u32> {
        self.env.mock_all_auths();
        match self
            .contract
            .try_object(&self.repayment, who, &self.text(text))
        {
            Ok(number) => Ok(number.unwrap()),
            Err(error) => Err(error.unwrap().get_code()),
        }
    }

    fn all(&self) -> std::vec::Vec<Objection> {
        self.contract.list(&self.repayment, &0).iter().collect()
    }
}

#[test]
fn anyone_can_object_and_the_lead_can_answer() {
    let world = World::new();
    let [ana, ben] = [(); 2].map(|()| Address::generate(&world.env));
    assert_eq!(world.object(&ana, "I am missing"), Ok(0));
    assert_eq!(world.object(&ben, "I am owed 50, not 5"), Ok(1));
    world
        .contract
        .answer(&world.repayment, &1, &world.text("You are right"));
    world.contract.withdraw(&world.repayment, &ben);

    let [first, second] = &world.all()[..] else {
        panic!("two people objected")
    };
    assert_eq!((&first.who, first.withdrawn), (&ana, false));
    assert_eq!(first.text, world.text("I am missing"));
    assert_eq!(first.file_hash, world.config.file_hash);
    assert_eq!(second.answer, world.text("You are right"));
    assert_eq!(second.text, world.text("I am owed 50, not 5"));
    assert!(second.withdrawn);
}

#[test]
fn a_second_objection_replaces_the_first() {
    let world = World::new();
    let ana = Address::generate(&world.env);
    world.object(&ana, "First").unwrap();
    world
        .contract
        .answer(&world.repayment, &0, &world.text("Fixed"));
    world.contract.withdraw(&world.repayment, &ana);
    let file_hash = BytesN::from_array(&world.env, &[8; 32]);
    world.publish(&repayment::Config {
        file_hash: file_hash.clone(),
        ..world.config.clone()
    });
    assert_eq!(world.object(&ana, "Still wrong"), Ok(0));

    let [only] = &world.all()[..] else {
        panic!("one person objected")
    };
    assert_eq!(only.text, world.text("Still wrong"));
    assert_eq!(only.file_hash, file_hash);
    assert!(only.answer.is_empty() && !only.withdrawn);
}

#[test]
fn objections_end_at_the_lock_but_answers_do_not() {
    let world = World::new();
    let ana = Address::generate(&world.env);
    world.env.ledger().set_timestamp(LOCKS_AT - 1);
    assert_eq!(world.object(&ana, "In time"), Ok(0));
    world.env.ledger().set_timestamp(LOCKS_AT);
    let too_late = ObjectionError::TooLate as u32;
    assert_eq!(world.object(&ana, "Too late"), Err(too_late));
    world
        .contract
        .answer(&world.repayment, &0, &world.text("Sorry"));
    assert_eq!(world.all()[0].answer, world.text("Sorry"));

    let other = World::new();
    other.publish(&repayment::Config {
        cancelled: true,
        ..other.config.clone()
    });
    let ben = Address::generate(&other.env);
    assert_eq!(other.object(&ben, "Cancelled"), Err(too_late));
}

#[test]
fn a_text_must_be_there_and_be_short() {
    let world = World::new();
    let ana = Address::generate(&world.env);
    let bad = ObjectionError::BadText as u32;
    assert_eq!(world.object(&ana, ""), Err(bad));
    assert_eq!(world.object(&ana, &"x".repeat(501)), Err(bad));
    assert_eq!(world.object(&ana, &"x".repeat(500)), Ok(0));
}

#[test]
fn nobody_can_speak_for_someone_else() {
    let world = World::new();
    let [ana, eve] = [(); 2].map(|()| Address::generate(&world.env));
    world.object(&ana, "Mine").unwrap();
    let text = world.text("Forged");
    let as_eve = |fn_name, args| {
        world.env.mock_auths(&[MockAuth {
            address: &eve,
            invoke: &MockAuthInvoke {
                contract: &world.contract.address,
                fn_name,
                args,
                sub_invokes: &[],
            },
        }]);
    };
    let refused = |call: &dyn Fn()| assert!(catch_unwind(AssertUnwindSafe(call)).is_err());

    as_eve(
        "object",
        (&world.repayment, &ana, &text).into_val(&world.env),
    );
    refused(&|| {
        world.contract.object(&world.repayment, &ana, &text);
    });
    as_eve("withdraw", (&world.repayment, &ana).into_val(&world.env));
    refused(&|| world.contract.withdraw(&world.repayment, &ana));
    as_eve(
        "answer",
        (&world.repayment, 0u32, &text).into_val(&world.env),
    );
    refused(&|| world.contract.answer(&world.repayment, &0, &text));
    assert_eq!(world.all()[0].text, world.text("Mine"));
}

#[test]
fn an_unknown_objection_has_no_answer() {
    let world = World::new();
    world.env.mock_all_auths();
    let none = ObjectionError::NoObjection as u32;
    let code = |error: soroban_sdk::Error| error.get_code();
    let ana = Address::generate(&world.env);
    let withdrawn = world.contract.try_withdraw(&world.repayment, &ana);
    assert_eq!(code(withdrawn.unwrap_err().unwrap()), none);
    let text = world.text("Hello");
    let answered = world.contract.try_answer(&world.repayment, &0, &text);
    assert_eq!(code(answered.unwrap_err().unwrap()), none);
}

#[test]
fn long_lists_come_in_pages_and_repayments_do_not_mix() {
    let world = World::new();
    for _ in 0..52 {
        world
            .object(&Address::generate(&world.env), "Missing")
            .unwrap();
    }
    assert_eq!(world.contract.count(&world.repayment), 52);
    assert_eq!(world.contract.list(&world.repayment, &0).len(), 50);
    assert_eq!(world.contract.list(&world.repayment, &50).len(), 2);
    assert_eq!(world.contract.list(&world.repayment, &60).len(), 0);
    let other = Address::generate(&world.env);
    assert_eq!(world.contract.count(&other), 0);
    assert_eq!(world.contract.list(&other, &0).len(), 0);
}

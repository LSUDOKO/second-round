use proptest::prelude::*;
use soroban_sdk::{testutils::Address as _, Address, BytesN, Env};
use std::vec::Vec;

use crate::{
    rule::due,
    table::{Row, Table},
};

/// (owed, prior, catch_up) for each row.
type Amounts = Vec<(i64, i64, i64)>;

fn table_of(env: &Env, amounts: &[(i64, i64, i64)]) -> (Table, Vec<Row>) {
    let person = Address::generate(env);
    let rows: Vec<Row> = amounts
        .iter()
        .enumerate()
        .map(|(index, &(owed, prior, catch_up))| Row {
            index: index as u32,
            claimant: person.clone(),
            pay_to: person.clone(),
            owed,
            prior,
            catch_up,
        })
        .collect();
    let table = Table {
        root: BytesN::from_array(env, &[0; 32]),
        depth: 0,
        owed: rows.iter().map(Row::unpaid).sum(),
        catch_up: rows.iter().map(|row| row.catch_up).sum(),
    };
    (table, rows)
}

fn amounts() -> impl Strategy<Value = Amounts> {
    // Mixes tiny debts with ones near the limit that 24 rows can share.
    let owed = prop_oneof![1..50i64, 1..1_000_000_000i64, 1..i64::MAX / 24];
    let row = owed
        .prop_flat_map(|owed| (Just(owed), 0..owed))
        .prop_flat_map(|(owed, prior)| (Just(owed), Just(prior), 0..=owed - prior));
    prop::collection::vec(row, 1..24)
}

proptest! {
    #[test]
    fn shares_stay_within_the_debt_and_the_deposits(
        amounts in amounts(), a in 0.0..=1.0f64, b in 0.0..=1.0f64,
    ) {
        let env = Env::default();
        let (table, rows) = table_of(&env, &amounts);
        let at = |part: f64| ((table.owed as f64 * part) as i64).clamp(0, table.owed);
        let (early, late) = (at(a.min(b)), at(a.max(b)));

        let mut total = 0;
        for row in &rows {
            let share = due(&table, row, late);
            prop_assert!(share <= row.unpaid());
            prop_assert!(due(&table, row, early) <= share, "a share went down");
            total += share as i128;
        }
        prop_assert!(total <= late as i128);
        // Each row rounds down at most twice.
        prop_assert!(late as i128 - total <= 2 * rows.len() as i128);
    }

    #[test]
    fn full_funding_pays_every_debt_exactly(amounts in amounts()) {
        let env = Env::default();
        let (table, rows) = table_of(&env, &amounts);
        for row in &rows {
            prop_assert_eq!(due(&table, row, table.owed), row.unpaid());
        }
    }
}

#[test]
fn skipped_people_are_paid_first() {
    let env = Env::default();
    // Everyone is owed 100. Round one paid 40 to all but the last.
    let (table, rows) = table_of(&env, &[(100, 40, 0), (100, 40, 0), (100, 0, 40)]);
    let shares = |counted| -> Vec<i64> { rows.iter().map(|r| due(&table, r, counted)).collect() };

    assert_eq!(shares(0), [0, 0, 0]);
    assert_eq!(shares(40), [0, 0, 40]);
    assert_eq!(shares(70), [10, 10, 50]);
    assert_eq!(shares(220), [60, 60, 100]);
}

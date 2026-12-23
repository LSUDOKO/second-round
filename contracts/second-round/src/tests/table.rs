use serde_json::Value;
use soroban_sdk::{testutils::Address as _, Address, Bytes, Env, String};
use std::{format, vec::Vec};

use super::tree::Tree;
use crate::{
    rule::due,
    table::{Row, Table, STEP},
    RepayError,
};

fn sample(env: &Env) -> Tree {
    let amounts = [
        (1000, 400, 0),
        (7, 0, 2),
        (333, 0, 133),
        (90, 36, 0),
        (50, 0, 20),
    ];
    let rows = amounts
        .iter()
        .enumerate()
        .map(|(index, &(owed, prior, catch_up))| Row {
            index: index as u32,
            claimant: Address::generate(env),
            pay_to: Address::generate(env),
            owed,
            prior,
            catch_up,
        })
        .collect();
    Tree::new(env, rows)
}

/// The contract error, or `None` if the row was accepted.
fn refusal(env: &Env, table: &Table, row: &Row, proof: &Bytes) -> Option<RepayError> {
    let contract = env.register(Host, ());
    HostClient::new(env, &contract)
        .try_verify(table, row, proof)
        .err()
        .map(|error| error.expect("the contract trapped instead of refusing"))
}

#[soroban_sdk::contract]
struct Host;

#[soroban_sdk::contractimpl]
impl Host {
    pub fn verify(env: Env, table: Table, row: Row, proof: Bytes) -> Result<(), RepayError> {
        table.verify(&env, &row, &proof);
        Ok(())
    }
}

#[test]
fn every_row_proves() {
    let env = Env::default();
    let tree = sample(&env);
    for (i, row) in tree.rows.iter().enumerate() {
        assert_eq!(refusal(&env, &tree.table, row, &tree.proof(&env, i)), None);
    }
}

#[test]
fn a_changed_proof_is_refused() {
    let env = Env::default();
    let tree = sample(&env);
    let row = &tree.rows[2];
    let proof: Bytes = tree.proof(&env, 2);
    let refused = |proof: &Bytes| refusal(&env, &tree.table, row, proof);

    for i in 0..proof.len() {
        let mut changed = proof.clone();
        changed.set(i, proof.get(i).unwrap() ^ 1);
        assert_eq!(refused(&changed), Some(RepayError::BadProof), "byte {i}");
    }
    assert_eq!(refused(&proof.slice(STEP..)), Some(RepayError::BadProof));
    let mut long = proof.clone();
    long.append(&proof.slice(..STEP));
    assert_eq!(refused(&long), Some(RepayError::BadProof));
}

#[test]
fn a_changed_row_is_refused() {
    let env = Env::default();
    let tree = sample(&env);
    let (row, proof) = (tree.rows[2].clone(), tree.proof(&env, 2));
    let refused = |row: Row| refusal(&env, &tree.table, &row, &proof);
    let stranger = Address::generate(&env);

    let forged = [
        Row {
            index: 3,
            ..row.clone()
        },
        Row {
            claimant: stranger.clone(),
            ..row.clone()
        },
        Row {
            pay_to: stranger,
            ..row.clone()
        },
        Row {
            owed: 334,
            ..row.clone()
        },
        Row {
            prior: 1,
            ..row.clone()
        },
        Row {
            catch_up: 134,
            ..row.clone()
        },
    ];
    for row in forged {
        assert_eq!(refused(row), Some(RepayError::BadProof));
    }
    let invalid = [
        // The same path, counted past the end of the tree.
        Row {
            index: 2 + 8,
            ..row.clone()
        },
        Row {
            owed: 0,
            ..row.clone()
        },
        Row {
            prior: -1,
            ..row.clone()
        },
        Row {
            catch_up: -1,
            ..row.clone()
        },
        Row {
            catch_up: 334,
            ..row
        },
    ];
    for row in invalid {
        assert_eq!(refused(row), Some(RepayError::BadRow));
    }
}

#[test]
fn a_mistyped_commitment_is_refused() {
    let env = Env::default();
    let tree = sample(&env);
    let mut root = tree.table.root.to_array();
    root[0] ^= 1;
    let table = &tree.table;
    let wrong = [
        Table {
            root: soroban_sdk::BytesN::from_array(&env, &root),
            ..table.clone()
        },
        Table {
            depth: 4,
            ..table.clone()
        },
        Table {
            depth: 40,
            ..table.clone()
        },
        Table {
            owed: table.owed + 1,
            ..table.clone()
        },
        Table {
            catch_up: table.catch_up - 1,
            ..table.clone()
        },
    ];
    for table in wrong {
        let refused = refusal(&env, &table, &tree.rows[0], &tree.proof(&env, 0));
        assert_eq!(refused, Some(RepayError::BadProof));
    }
}

/// `src/lib/table.ts` writes this file. Both languages must agree on every byte and amount.
#[test]
fn the_typescript_table_is_the_same() {
    let env = Env::default();
    let file: Value =
        serde_json::from_str(include_str!("../../../../fixtures/table.json")).unwrap();
    let int = |v: &Value| v.as_str().unwrap().parse::<i64>().unwrap();
    let address = |v: &Value| Address::from_string(&String::from_str(&env, v.as_str().unwrap()));
    let hex = |bytes: Bytes| -> std::string::String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    };

    let listed = file["rows"].as_array().unwrap();
    let rows: Vec<Row> = listed
        .iter()
        .enumerate()
        .map(|(index, row)| Row {
            index: index as u32,
            claimant: address(&row["claimant"]),
            pay_to: address(&row["payTo"]),
            owed: int(&row["owed"]),
            prior: int(&row["prior"]),
            catch_up: int(&row["catchUp"]),
        })
        .collect();
    let tree = Tree::new(&env, rows);

    assert_eq!(
        hex(tree.table.root.clone().into()),
        file["root"].as_str().unwrap()
    );
    assert_eq!(tree.table.depth as u64, file["depth"].as_u64().unwrap());
    assert_eq!(tree.table.owed, int(&file["owed"]));
    assert_eq!(tree.table.catch_up, int(&file["catchUp"]));
    for (i, row) in tree.rows.iter().enumerate() {
        let proof = tree.proof(&env, i);
        assert_eq!(hex(proof.clone()), listed[i]["proof"].as_str().unwrap());
        assert_eq!(refusal(&env, &tree.table, row, &proof), None);
        for (counted, share) in listed[i]["due"].as_object().unwrap() {
            assert_eq!(due(&tree.table, row, counted.parse().unwrap()), int(share));
        }
    }
}

#[test]
fn debt_cannot_hide_behind_a_negative_sum() {
    let env = Env::default();
    let mut rows = sample(&env).rows;
    rows.truncate(2);
    // Without the check, a debt of 600 would prove inside a published total of 100.
    (rows[1].owed, rows[1].catch_up) = (-500, 0);
    let tree = Tree::new(&env, rows);
    assert_eq!(tree.table.owed, 100);
    let refused = refusal(&env, &tree.table, &tree.rows[0], &tree.proof(&env, 0));
    assert_eq!(refused, Some(RepayError::BadProof));
}

#[test]
fn catch_up_cannot_be_more_than_the_debt() {
    let env = Env::default();
    let mut rows = sample(&env).rows;
    rows.truncate(2);
    // A hidden row owed nothing, with a huge catch-up, would soak up every deposit.
    (rows[1].owed, rows[1].prior, rows[1].catch_up) = (0, 0, 1_000_000);
    let tree = Tree::new(&env, rows);
    let refused = refusal(&env, &tree.table, &tree.rows[0], &tree.proof(&env, 0));
    assert_eq!(refused, Some(RepayError::BadProof));
}

#[test]
fn catch_up_cannot_hide_behind_a_negative_sum() {
    let env = Env::default();
    let mut rows = sample(&env).rows;
    rows.truncate(2);
    // It would make the total smaller than the parts, so skipped people would get too much.
    (rows[1].owed, rows[1].prior, rows[1].catch_up) = (500, 0, -5);
    let tree = Tree::new(&env, rows);
    let refused = refusal(&env, &tree.table, &tree.rows[0], &tree.proof(&env, 0));
    assert_eq!(refused, Some(RepayError::BadProof));
}

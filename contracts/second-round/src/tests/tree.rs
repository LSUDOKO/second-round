//! Builds tables for tests. Written apart from `table.rs` so that a mistake there shows up.
use soroban_sdk::{xdr::ToXdr, Address, Bytes, BytesN, Env};
use std::vec::Vec;

use crate::table::{Row, Table};

type Node = (Vec<u8>, i64, i64);

pub struct Tree {
    pub rows: Vec<Row>,
    pub table: Table,
    levels: Vec<Vec<Node>>,
}

fn sha256(env: &Env, bytes: &[u8]) -> Vec<u8> {
    let hash = env.crypto().sha256(&Bytes::from_slice(env, bytes));
    hash.to_array().to_vec()
}

fn xdr(env: &Env, address: &Address) -> Vec<u8> {
    address.clone().to_xdr(env).iter().collect()
}

fn encode((hash, owed, catch_up): &Node) -> Vec<u8> {
    [&hash[..], &owed.to_be_bytes(), &catch_up.to_be_bytes()].concat()
}

impl Tree {
    pub fn new(env: &Env, rows: Vec<Row>) -> Tree {
        let mut level: Vec<Node> = rows
            .iter()
            .map(|row| {
                let bytes = [
                    &[0][..],
                    &xdr(env, &row.claimant),
                    &xdr(env, &row.pay_to),
                    &row.owed.to_be_bytes(),
                    &row.prior.to_be_bytes(),
                    &row.catch_up.to_be_bytes(),
                ]
                .concat();
                (sha256(env, &bytes), row.owed - row.prior, row.catch_up)
            })
            .collect();
        level.resize(rows.len().next_power_of_two(), (std::vec![0; 32], 0, 0));
        let mut levels = std::vec![level];
        while levels[levels.len() - 1].len() > 1 {
            let above = levels[levels.len() - 1]
                .chunks(2)
                .map(|pair| {
                    let bytes = [&[1][..], &encode(&pair[0]), &encode(&pair[1])].concat();
                    let owed = pair[0].1 + pair[1].1;
                    (sha256(env, &bytes), owed, pair[0].2 + pair[1].2)
                })
                .collect();
            levels.push(above);
        }
        let (root, owed, catch_up) = levels[levels.len() - 1][0].clone();
        let table = Table {
            root: BytesN::from_array(env, &root.try_into().unwrap()),
            depth: levels.len() as u32 - 1,
            owed,
            catch_up,
        };
        Tree {
            rows,
            table,
            levels,
        }
    }

    pub fn proof(&self, env: &Env, index: usize) -> Bytes {
        let below_root = &self.levels[..self.levels.len() - 1];
        let steps = below_root.iter().enumerate();
        let bytes: Vec<u8> = steps
            .flat_map(|(i, nodes)| encode(&nodes[(index >> i) ^ 1]))
            .collect();
        Bytes::from_slice(env, &bytes)
    }
}

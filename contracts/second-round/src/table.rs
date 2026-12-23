//! The published debt table: one Merkle sum tree per asset.
use soroban_sdk::{contracttype, panic_with_error, xdr::ToXdr, Address, Bytes, BytesN, Env};

use crate::RepayError;

/// Enough for about a million rows, and small enough that a proof always fits a transaction.
pub const MAX_DEPTH: u32 = 20;
/// Bytes per proof level: a hash and two sums.
pub const STEP: u32 = 48;

/// The commitment to one asset's table. Amounts are in the token's smallest unit.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Table {
    pub root: BytesN<32>,
    pub depth: u32,
    /// Sum of `owed - prior` over all rows.
    pub owed: i64,
    /// Sum of `catch_up` over all rows.
    pub catch_up: i64,
}

/// One debt. `pay_to` receives the money; `claimant` records who it is for.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    pub index: u32,
    pub claimant: Address,
    pub pay_to: Address,
    pub owed: i64,
    /// Already paid before this contract existed.
    pub prior: i64,
    /// What this row needs to reach the share round one gave to others. Paid first.
    pub catch_up: i64,
}

impl Row {
    pub fn unpaid(&self) -> i64 {
        self.owed - self.prior
    }

    fn is_valid(&self, depth: u32) -> bool {
        self.prior >= 0
            && self.owed > self.prior
            && self.catch_up >= 0
            && self.catch_up <= self.unpaid()
            && self.index >> depth == 0
    }

    fn leaf(&self, env: &Env) -> Node {
        let mut bytes = Bytes::from_array(env, &[0]);
        bytes.append(&self.claimant.clone().to_xdr(env));
        bytes.append(&self.pay_to.clone().to_xdr(env));
        for amount in [self.owed, self.prior, self.catch_up] {
            bytes.extend_from_array(&amount.to_be_bytes());
        }
        Node {
            hash: env.crypto().sha256(&bytes).to_array(),
            owed: self.unpaid(),
            catch_up: self.catch_up,
        }
    }
}

struct Node {
    hash: [u8; 32],
    owed: i64,
    catch_up: i64,
}

impl Node {
    fn encode(&self) -> [u8; STEP as usize] {
        let mut out = [0; STEP as usize];
        out[..32].copy_from_slice(&self.hash);
        out[32..40].copy_from_slice(&self.owed.to_be_bytes());
        out[40..].copy_from_slice(&self.catch_up.to_be_bytes());
        out
    }

    /// `None` for sums that no real rows have. A negative one could hide debt elsewhere in the
    /// tree, and more catch-up than debt could lock money.
    fn decode(bytes: &[u8; STEP as usize]) -> Option<Node> {
        let (hash, sums) = bytes.split_first_chunk::<32>()?;
        let (owed, catch_up) = sums.split_first_chunk::<8>()?;
        let owed = i64::from_be_bytes(*owed);
        let catch_up = i64::from_be_bytes(catch_up.try_into().ok()?);
        (owed >= catch_up && catch_up >= 0).then_some(Node {
            hash: *hash,
            owed,
            catch_up,
        })
    }

    /// Hashes both children's sums separately. Hashing only the total would let rows worth
    /// more than the total all prove.
    fn join(env: &Env, left: &Node, right: &Node) -> Option<Node> {
        let mut bytes = [1; 1 + 2 * STEP as usize];
        bytes[1..1 + STEP as usize].copy_from_slice(&left.encode());
        bytes[1 + STEP as usize..].copy_from_slice(&right.encode());
        Some(Node {
            hash: env
                .crypto()
                .sha256(&Bytes::from_array(env, &bytes))
                .to_array(),
            owed: left.owed.checked_add(right.owed)?,
            catch_up: left.catch_up.checked_add(right.catch_up)?,
        })
    }
}

impl Table {
    /// Fails unless `row` is in this table.
    pub fn verify(&self, env: &Env, row: &Row, proof: &Bytes) {
        if self.depth > MAX_DEPTH || proof.len() != self.depth * STEP {
            panic_with_error!(env, RepayError::BadProof)
        }
        if !row.is_valid(self.depth) {
            panic_with_error!(env, RepayError::BadRow)
        }
        let matches = self.climb(env, row, proof).is_some_and(|top| {
            top.hash == self.root.to_array()
                && top.owed == self.owed
                && top.catch_up == self.catch_up
        });
        if !matches {
            panic_with_error!(env, RepayError::BadProof)
        }
    }

    fn climb(&self, env: &Env, row: &Row, proof: &Bytes) -> Option<Node> {
        let mut node = row.leaf(env);
        for level in 0..self.depth {
            let mut step = [0; STEP as usize];
            proof
                .slice(level * STEP..(level + 1) * STEP)
                .copy_into_slice(&mut step);
            let sibling = Node::decode(&step)?;
            node = if row.index >> level & 1 == 0 {
                Node::join(env, &node, &sibling)?
            } else {
                Node::join(env, &sibling, &node)?
            };
        }
        Some(node)
    }
}

//! A small ledger for contract tests: native XLM, one repaid asset, and people.
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, IssuerFlags, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        AccountEntry, AccountEntryExt, AccountId, Asset, LedgerEntry, LedgerEntryData,
        LedgerEntryExt, LedgerKey, LedgerKeyAccount, Limits, PublicKey, ScAddress, SequenceNumber,
        Thresholds, Uint256, WriteXdr,
    },
    Address, Bytes, BytesN, Env, TryIntoVal, Vec as HostVec,
};
use std::{rc::Rc, vec::Vec};

use super::tree::Tree;
use crate::{
    table::{Row, Table},
    Import, SecondRound, SecondRoundClient, Setup,
};

pub const NOTICE: u64 = 100;
pub const BUDGET_PERIOD: u64 = 1_000;
pub const XLM: i64 = 10_000_000;

/// (owed, prior, catch_up)
pub const AMOUNTS: [(i64, i64, i64); 6] = [
    (1000, 400, 0),
    (7, 0, 2),
    (333, 0, 133),
    (90, 36, 0),
    (5000, 2000, 0),
    (50, 0, 20),
];

pub struct World<'a> {
    pub env: Env,
    pub contract: SecondRoundClient<'a>,
    pub xlm: Address,
    pub asset: Address,
    pub lead: Address,
    pub return_to: Address,
    pub tree: Tree,
}

pub fn new_env() -> Env {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    // The test ledger starts with no reserve. Both public networks use half an XLM.
    env.ledger()
        .with_mut(|ledger| ledger.base_reserve = (XLM / 2) as u32);
    env
}

/// Puts an account on the ledger. `n` makes its address.
pub fn open_account(env: &Env, n: u8, xlm: i64) -> Address {
    let account_id = AccountId(PublicKey::PublicKeyTypeEd25519(Uint256([n; 32])));
    let key = LedgerKey::Account(LedgerKeyAccount {
        account_id: account_id.clone(),
    });
    let entry = LedgerEntry {
        last_modified_ledger_seq: 0,
        data: LedgerEntryData::Account(AccountEntry {
            account_id,
            balance: xlm,
            seq_num: SequenceNumber(0),
            num_sub_entries: 0,
            inflation_dest: None,
            flags: 0,
            home_domain: Default::default(),
            thresholds: Thresholds([1, 0, 0, 0]),
            signers: Default::default(),
            ext: AccountEntryExt::V0,
        }),
        ext: LedgerEntryExt::V0,
    };
    let host = env.host();
    host.add_ledger_entry(&Rc::new(key), &Rc::new(entry), None)
        .unwrap();
    account_address(env, n)
}

/// The address `open_account(n)` would have, whether or not the account exists.
pub fn account_address(env: &Env, n: u8) -> Address {
    let id = AccountId(PublicKey::PublicKeyTypeEd25519(Uint256([n; 32])));
    ScAddress::Account(id).try_into_val(env).unwrap()
}

pub fn native_xlm(env: &Env) -> Address {
    let asset = Asset::Native.to_xdr(Limits::none()).unwrap();
    let asset = Bytes::from_slice(env, &asset);
    env.deployer().with_stellar_asset(asset).deploy()
}

pub fn new_asset(env: &Env) -> Address {
    let asset = env.register_stellar_asset_contract_v2(Address::generate(env));
    // Like USDC, the issuer can freeze an address.
    asset.issuer().set_flag(IssuerFlags::RevocableFlag);
    asset.address()
}

pub fn rows(people: &[Address], amounts: &[(i64, i64, i64)]) -> Vec<Row> {
    amounts
        .iter()
        .zip(people)
        .enumerate()
        .map(|(index, (&(owed, prior, catch_up), person))| Row {
            index: index as u32,
            claimant: person.clone(),
            pay_to: person.clone(),
            owed,
            prior,
            catch_up,
        })
        .collect()
}

pub fn import(env: &Env, asset: &Address, tree: &Tree, sample: usize) -> Import {
    Import {
        asset: asset.clone(),
        table: tree.table.clone(),
        sample: tree.rows[sample].clone(),
        proof: tree.proof(env, sample),
    }
}

impl World<'_> {
    /// Six people who can all receive the asset.
    pub fn new() -> Self {
        let env = new_env();
        let people: Vec<Address> = AMOUNTS.iter().map(|_| Address::generate(&env)).collect();
        World::with_rows(env.clone(), rows(&people, &AMOUNTS))
    }

    pub fn with_rows(env: Env, rows: Vec<Row>) -> Self {
        let (xlm, asset) = (native_xlm(&env), new_asset(&env));
        World::build(env, xlm, asset, rows)
    }

    pub fn build(env: Env, xlm: Address, asset: Address, rows: Vec<Row>) -> Self {
        let tree = Tree::new(&env, rows);
        let (lead, return_to) = (Address::generate(&env), Address::generate(&env));
        let setup = Setup {
            lead: lead.clone(),
            return_to: return_to.clone(),
            xlm: xlm.clone(),
            notice: NOTICE,
            budget_period: BUDGET_PERIOD,
        };
        let imports = vec![&env, import(&env, &asset, &tree, 0)];
        let id = env.register(SecondRound, (setup, file_hash(&env, 1), imports));
        let contract = SecondRoundClient::new(&env, &id);
        World {
            env,
            contract,
            xlm,
            asset,
            lead,
            return_to,
            tree,
        }
    }

    pub fn pass(&self, seconds: u64) {
        self.env
            .ledger()
            .with_mut(|ledger| ledger.timestamp += seconds);
    }

    pub fn locked(self) -> Self {
        self.pass(NOTICE);
        self
    }

    pub fn mint(&self, to: &Address, amount: i64) {
        StellarAssetClient::new(&self.env, &self.asset).mint(to, &(amount as i128));
    }

    pub fn deposit(&self, amount: i64) -> i64 {
        let from = Address::generate(&self.env);
        self.mint(&from, amount);
        self.contract.deposit(&from, &self.asset, &amount)
    }

    /// Rows and joined proofs, as `deliver` takes them.
    pub fn batch(&self, indexes: &[usize]) -> (HostVec<Row>, Bytes) {
        let mut rows = HostVec::new(&self.env);
        let mut proofs = Bytes::new(&self.env);
        for &i in indexes {
            rows.push_back(self.tree.rows[i].clone());
            proofs.append(&self.tree.proof(&self.env, i));
        }
        (rows, proofs)
    }

    pub fn deliver(&self, indexes: &[usize]) -> i64 {
        let (rows, proofs) = self.batch(indexes);
        self.contract.deliver(&self.asset, &rows, &proofs).paid
    }

    pub fn everyone(&self) -> Vec<usize> {
        (0..self.tree.rows.len()).collect()
    }

    pub fn balance(&self, who: &Address) -> i64 {
        TokenClient::new(&self.env, &self.asset).balance(who) as i64
    }

    pub fn balances(&self) -> Vec<i64> {
        self.tree
            .rows
            .iter()
            .map(|row| self.balance(&row.pay_to))
            .collect()
    }

    pub fn with_table(&self, table: Table) -> HostVec<Import> {
        let import = import(&self.env, &self.asset, &self.tree, 0);
        vec![&self.env, Import { table, ..import }]
    }
}

pub fn file_hash(env: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(env, &[n; 32])
}

/// Stands in for a payee that is a contract, such as a lockup or a multisig wallet.
#[soroban_sdk::contract]
pub struct Vault;

#[soroban_sdk::contractimpl]
impl Vault {}

/// Runs the constructor as an ordinary call, because the test environment signs for `register`.
#[soroban_sdk::contract]
pub struct Factory;

#[soroban_sdk::contractimpl]
impl Factory {
    pub fn create(env: Env, setup: Setup, file_hash: BytesN<32>, imports: HostVec<Import>) {
        SecondRound::__constructor(env, setup, file_hash, imports);
    }
}

#![no_std]
//! Repays a fixed list of people as recovered money arrives in pieces.
//! The rules are in `docs/DESIGN.md`.

#[cfg(test)]
extern crate std;

mod error;
mod rule;
mod table;
#[cfg(test)]
mod tests;

pub use error::RepayError;
pub use rule::due;
pub use table::{Row, Table};

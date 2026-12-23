#![no_std]
//! Repays a fixed list of people as recovered money arrives in pieces.
//! The rules are in `docs/DESIGN.md`.

mod error;

pub use error::RepayError;

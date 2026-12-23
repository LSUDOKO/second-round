use soroban_sdk::contracterror;

/// Codes start at 101. A token's own codes are below 100 and reach the caller in the same form.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RepayError {
    /// The setup is empty, repeated or out of range.
    BadConfig = 101,
    /// Only Stellar Asset Contracts are accepted.
    NotStellarAsset = 102,
    /// This asset is not repaid here.
    NoTable = 103,
    /// The row is not in the published table.
    BadProof = 104,
    /// The row's amounts or position are not valid, or it pays someone else.
    BadRow = 105,
    /// The notice period has not ended.
    NotLocked = 106,
    /// The table is locked and can no longer change.
    Locked = 107,
    /// This repayment was cancelled.
    Cancelled = 108,
    /// There is no new money to take, or the debt is already covered.
    NothingToTake = 109,
    /// Nothing is due to this person now.
    NothingDue = 110,
    /// The claim needs more XLM than the signer allowed.
    OverCap = 111,
    /// The payee needs XLM of their own first.
    NeedsXlm = 112,
    /// The token refused the transfer.
    TokenRefused = 113,
    /// The XLM budget has ended.
    BudgetClosed = 114,
    /// The XLM budget has not ended yet.
    BudgetOpen = 115,
}

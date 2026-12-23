/** Explains an address that cannot be looked up, or returns undefined if it can. */
export function wrong(address: string): string | undefined {
  if (/^[GC][A-Z2-7]{55}$/.test(address)) return undefined;
  if (/^S[A-Z2-7]{55}$/.test(address)) {
    return "That is a secret key, not an address. Anyone who has it can take the money. It was not sent anywhere and has been cleared. Your address starts with G.";
  }
  if (/^M[A-Z2-7]{68}$/.test(address)) {
    return "That is a muxed address. Look up the address it belongs to, which starts with G.";
  }
  return "That is not a Stellar address. It has 56 letters and numbers, and starts with G or C.";
}

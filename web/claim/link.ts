import { SITE_URL } from "../../src/lib/endpoints";

/**
 * Reads a contract address out of what someone pasted. People who lost money are sent links to
 * copies of recovery sites, so a link to anywhere else is refused with a warning.
 */
export function fromLink(
  pasted: string,
  here = location.host,
): { contract: string } | { problem: string } {
  const text = pasted.trim();
  if (!/[/.:]/.test(text)) return { contract: text };
  const url = URL.parse(text.includes("://") ? text : `https://${text}`);
  if (!url) return { problem: "This is neither a contract address nor a link." };
  if (url.host !== here && url.host !== new URL(SITE_URL).host) {
    return {
      problem: `This link goes to ${url.host}, which is not this site. Do not sign anything there, and never type a secret key. Ask the recovery team for the contract address.`,
    };
  }
  const contract = url.searchParams.get("contract");
  return contract ? { contract } : { problem: "This link names no repayment." };
}

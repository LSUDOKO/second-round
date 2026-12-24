// The site's pages use this file, so it must not import the Stellar SDK.

/** The account that made round one after the Comet exploit, on the main network. */
export const PAYER = "GCGWLP2YIOBV2RISNXBAXPD4E7QNQB2IOEHUFWICAQA2RLBTIKTUJXXD";

/** Who is owed what, as the recovery team published it. */
export const SOURCE =
  "https://github.com/xycloo/blend-comet-lp-remediation/blob/a85f356b966eb6974e638dc4aad9bbf1046f3931/out/entitlements-64112319.csv";

/** The day it did so, in UTC. */
export const ROUND_ONE_DAY = "2026-10-23";

/** The two assets, and the money round one shared out, from docs/funds.json in the source. */
export const ASSETS = {
  blnd: {
    name: "BLND:GDJEHTBE6ZHUXSWFI642DCGLUOECLHPF3KSXHPXTSTJ7E3JF6MQ5EZYY",
    funds: 252_147_178_089_322n,
  },
  usdc: {
    name: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    funds: 2_018_057_309_318n,
  },
};

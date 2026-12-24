// The site's pages use this file, so it must not import the Stellar SDK.

/** The account that made round one after the Comet exploit, on the main network. */
export const PAYER = "GCGWLP2YIOBV2RISNXBAXPD4E7QNQB2IOEHUFWICAQA2RLBTIKTUJXXD";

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

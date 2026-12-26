import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import {
  CIRCLE_URL,
  HORIZON_URL,
  PUBLIC_HORIZON_URL,
  PUBLIC_RPC_URL,
  RPC_URL,
} from "./src/lib/endpoints";
import { contractReads } from "./web/reads";

const FRIENDBOT_URL = "https://friendbot.stellar.org";
/** Without one, the site cannot report errors at all. */
const dsn = process.env.VITE_SENTRY_DSN;

/**
 * Encodes the contract reads of the published repayment when the site is built. The pages that
 * only read can then ask the network directly, without sending the Stellar SDK to the visitor.
 */
const reads: Plugin = {
  name: "contract-reads",
  resolveId: (id) => (id === "virtual:contract-reads" ? "\0contract-reads" : undefined),
  load: async (id) =>
    id === "\0contract-reads"
      ? `export default ${JSON.stringify(await contractReads())}`
      : undefined,
};

/** The saved repayments work from a link even where the service that keeps tables does not run. */
const tables: Plugin = {
  name: "saved-tables",
  apply: "build",
  async generateBundle() {
    for (const name of ["testnet", "comet-size", "unfinished", "open", "objections"]) {
      const source = await readFile(`deployments/${name}-table.json`);
      const hash = createHash("sha256").update(source).digest("hex");
      this.emitFile({ type: "asset", fileName: `api/tables/${hash}`, source });
    }
  },
};

/** The built pages may run their own code, talk to testnet and read the main network. */
const policy: Plugin = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      injectTo: "head-prepend",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: [
          "default-src 'self'",
          `connect-src 'self' ${RPC_URL} ${HORIZON_URL} ${PUBLIC_HORIZON_URL} ${PUBLIC_RPC_URL} ${FRIENDBOT_URL} ${CIRCLE_URL} ${dsn ? new URL(dsn).origin : ""}`,
          "object-src 'none'",
          "base-uri 'none'",
        ].join("; "),
      },
    },
  ],
};

const page = (path: string) => `web/${path}index.html`;

export default defineConfig({
  root: "web",
  appType: "mpa",
  plugins: [react(), reads, tables, policy],
  server: { fs: { allow: [".."] } },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    // `bun run release` sends these to Sentry and then deletes them.
    sourcemap: dsn ? "hidden" : false,
    // The policy above does not allow data: URLs, which small images would become.
    assetsInlineLimit: 0,
    // The Stellar SDK is larger than the default limit. It is only loaded for a run or a check.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      input: [
        page(""),
        page("look-up/"),
        page("try/"),
        page("start/"),
        page("claim/"),
        page("repayment/"),
        page("check/"),
        page("unclaimed/"),
        page("return/"),
        "web/404.html",
      ],
    },
  },
});

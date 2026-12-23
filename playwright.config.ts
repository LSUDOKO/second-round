import { defineConfig } from "@playwright/test";

const url = "http://localhost:4180";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  timeout: 90_000, // The accessibility check is slow on a busy machine.
  // PW_CHANNEL=chrome uses an installed Chrome, so nothing has to be downloaded.
  use: { baseURL: url, channel: process.env.PW_CHANNEL },
  // Never reuses a running server, which could be showing another build.
  webServer: { command: "bun --bun run preview", url },
});

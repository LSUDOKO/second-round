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
  webServer: [
    { command: "bun --bun run preview", url },
    {
      // The same site with error reporting on. The tests answer for Sentry, so nothing is sent.
      command:
        "bun --bun vite build --configLoader native --outDir ../target/monitored && bun --bun vite preview --configLoader native --outDir ../target/monitored --port 4181 --strictPort --bypass-lock",
      env: { VITE_SENTRY_DSN: "https://key@sentry.invalid/1" },
      url: "http://localhost:4181",
    },
  ],
});

import * as Sentry from "@sentry/browser";
import { options } from "../src/lib/monitoring";

Sentry.init({
  ...options,
  dsn: import.meta.env.VITE_SENTRY_DSN,
  // Left out: sessions, which count visits, and breadcrumbs, which record what someone did.
  defaultIntegrations: [
    Sentry.linkedErrorsIntegration(),
    Sentry.dedupeIntegration(),
    Sentry.httpContextIntegration(),
  ],
});

export const { captureException } = Sentry;

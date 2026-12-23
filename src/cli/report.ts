import { isExpected, options } from "../lib/monitoring";

/** Reports a bug, if the person running this has set a DSN. Sentry is loaded only then. */
export async function report(error: unknown): Promise<void> {
  // Our own name, so that a SENTRY_DSN set for another project is never used.
  const dsn = process.env.SECOND_ROUND_SENTRY_DSN;
  if (!dsn || isExpected(error)) return;
  const Sentry = await import("@sentry/bun");
  Sentry.init({
    ...options,
    dsn,
    // The defaults also send details about the machine.
    defaultIntegrations: false,
    integrations: [Sentry.linkedErrorsIntegration(), Sentry.contextLinesIntegration()],
    release: process.env.SECOND_ROUND_RELEASE,
  });
  Sentry.captureException(error);
  await Sentry.flush(2000);
}

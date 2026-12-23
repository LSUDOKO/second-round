/** Reports a bug if this build has a DSN. Sentry is only downloaded when there is a bug to send. */
export async function report(bug: unknown) {
  if (!import.meta.env.VITE_SENTRY_DSN) return;
  try {
    (await import("./monitoring")).captureException(bug);
  } catch {
    // The visitor may be offline or block Sentry. That must not become another bug.
  }
}

/** Catches what no other code did, including failures while React draws the page. */
export function watch() {
  window.addEventListener("error", ({ error, message }) => report(error ?? message));
  window.addEventListener("unhandledrejection", ({ reason }) => report(reason));
}

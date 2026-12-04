/**
 * Sentry for the API. Off unless SENTRY_DSN_API is set. Only unexpected
 * errors are reported: ApiError responses (4xx, paywall 402, …) are normal
 * control flow and never reach here.
 */
import * as Sentry from "@sentry/bun";

let enabled = false;

export function initMonitoring(config: {
  dsn?: string;
  release?: string;
  production: boolean;
}) {
  if (!config.dsn || enabled) return;
  Sentry.init({
    dsn: config.dsn,
    release: config.release,
    environment: config.production ? "production" : "development",
    // Errors only; no request tracing (keeps the free quota for errors).
    tracesSampleRate: 0,
    // Never read request bodies: capturing one locks the body stream in Bun, so the
    // raw-body routes (Modal callback, Dodo webhook) failed with "ReadableStream is locked".
    integrations: [Sentry.bunServerIntegration({ maxRequestBodySize: "none" })],
    beforeSend(event) {
      // Never ship cookies, auth headers or request bodies.
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        if (event.request.headers) {
          delete event.request.headers.cookie;
          delete event.request.headers.authorization;
        }
      }
      return event;
    },
  });
  enabled = true;
}

export function reportError(
  error: unknown,
  context: Record<string, unknown> = {},
) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setContext("request", context);
    if (typeof context.path === "string") scope.setTag("path", context.path);
    Sentry.captureException(error);
  });
}

export const flushMonitoring = (ms = 2000) =>
  enabled ? Sentry.flush(ms) : Promise.resolve(true);

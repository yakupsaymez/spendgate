/**
 * ADR-0005: outbox delivery rules. A worker leases a row for `OUTBOX_LEASE_MS` before calling SMTP
 * outside any transaction; every SMTP timeout together stays inside one lease, so a slow send can
 * never overlap a second worker's retry of the same row.
 */
export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_LEASE_MS = 120_000;
export const SMTP_TIMEOUTS = {
  connectionMs: 20_000,
  greetingMs: 10_000,
  socketMs: 60_000,
} as const;

/** Terminal `last_error` of a row whose token is no longer live (legacy rows: drizzle/0016). */
export const OUTBOX_TOKEN_INACTIVE = "TOKEN_INACTIVE";

const RETRY_BASE_MS = 60_000;
const RETRY_CAP_MS = 3_600_000;

/** Delay after the `attempt`-th failed send (1-based): 1, 2, 4, … minutes, capped at one hour. */
export function retryDelayMs(attempt: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1), RETRY_CAP_MS);
}

/** After a failed send: retry later (epoch ms), or close (no further attempt) and drop the raw link. */
export function afterFailure(
  attemptCount: number,
  now: Date,
): { nextAttemptAtMs: number | null; redact: boolean } {
  if (attemptCount >= OUTBOX_MAX_ATTEMPTS) return { nextAttemptAtMs: null, redact: true };
  return { nextAttemptAtMs: now.getTime() + retryDelayMs(attemptCount), redact: false };
}

const APPROVAL_PATH = /\/approve\/[A-Za-z0-9_-]+/g;
const REDACTED_PATH = "/approve/[redacted]";

/** The stored body holds a relative SPA path; the email needs it on the public origin. */
export function absoluteApprovalText(body: string, appOrigin: string): string {
  // A redacted path never matches: "[" is outside the token alphabet.
  return body.replace(APPROVAL_PATH, (path) => `${appOrigin}${path}`);
}

/** R4: once a row is sent or closed, the raw token must not stay in the database. */
export function redactApprovalLink(body: string): string {
  return body.replace(APPROVAL_PATH, REDACTED_PATH);
}

/** Deterministic per row, so a re-send after a crash is recognisable as the same message. */
export function messageIdOf(outboxId: string): string {
  return `<${outboxId}@spendgate>`;
}

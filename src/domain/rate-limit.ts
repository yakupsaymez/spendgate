/**
 * AC11.3 fixed-window counters (ADR-0005). Pure: the shell owns the in-process map and the clock.
 * A bucket whose window has passed (or lies in the future after a clock change) counts as empty.
 */
export type RateRule = { limit: number; windowMs: number };
export type Bucket = { count: number; windowStartMs: number; windowMs: number };

/** Failed logins per normalized email + client IP. */
export const LOGIN_RULE: RateRule = { limit: 5, windowMs: 300_000 };
/** Every request to `/approvals/*` per client IP. */
export const APPROVAL_RULE: RateRule = { limit: 60, windowMs: 60_000 };
/** ADR-0011 §6 (AC18.2): every `POST /documents/:id/resend` per client IP. */
export const RESEND_RULE: RateRule = { limit: 20, windowMs: 60_000 };

const isLive = (b: Bucket, nowMs: number) =>
  nowMs >= b.windowStartMs && nowMs < b.windowStartMs + b.windowMs;

/** 0 when a request is allowed; otherwise whole seconds until the window reopens. */
export function retryAfterSec(bucket: Bucket | undefined, nowMs: number, rule: RateRule): number {
  if (!bucket || !isLive(bucket, nowMs) || bucket.count < rule.limit) return 0;
  return Math.max(1, Math.ceil((bucket.windowStartMs + bucket.windowMs - nowMs) / 1000));
}

/** Counts one request into the live window, or opens a new one. */
export function hit(bucket: Bucket | undefined, nowMs: number, rule: RateRule): Bucket {
  if (bucket && isLive(bucket, nowMs)) return { ...bucket, count: bucket.count + 1 };
  return { count: 1, windowStartMs: nowMs, windowMs: rule.windowMs };
}

/** Drops stale buckets, then keeps at most `maxSize` of the newest windows. */
export function prune(
  buckets: ReadonlyMap<string, Bucket>,
  nowMs: number,
  maxSize: number,
): Map<string, Bucket> {
  const live = [...buckets].filter(([, b]) => isLive(b, nowMs));
  live.sort(([, a], [, b]) => b.windowStartMs - a.windowStartMs);
  return new Map(live.slice(0, maxSize));
}

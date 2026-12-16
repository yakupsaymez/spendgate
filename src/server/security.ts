import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";
import type { ApiErrorCode } from "../contracts/errors";
import { type Bucket, hit, prune, type RateRule, retryAfterSec } from "../domain/rate-limit";

/**
 * ADR-0005 counters live in this process's memory: one API process per deployment. A restart
 * resets them, which only ever loosens a limit for one window.
 */
export type RateLimiter = {
  /** 0 when allowed, else seconds to wait. */
  check(key: string, rule: RateRule, nowMs: number): number;
  record(key: string, rule: RateRule, nowMs: number): void;
  clear(key: string): void;
  /** Called by the worker each tick; also runs whenever the map reaches its cap. */
  prune(nowMs: number): void;
  readonly size: number;
};

const MAX_BUCKETS = 10_000;

export function createRateLimiter(maxSize = MAX_BUCKETS): RateLimiter {
  let buckets = new Map<string, Bucket>();
  return {
    check: (key, rule, nowMs) => retryAfterSec(buckets.get(key), nowMs, rule),
    record(key, rule, nowMs) {
      if (!buckets.has(key) && buckets.size >= maxSize)
        buckets = prune(buckets, nowMs, maxSize - 1);
      buckets.set(key, hit(buckets.get(key), nowMs, rule));
    },
    clear: (key) => {
      buckets.delete(key);
    },
    prune(nowMs) {
      buckets = prune(buckets, nowMs, maxSize);
    },
    get size() {
      return buckets.size;
    },
  };
}

export type SecurityOptions = {
  /** NULL (the default) trusts no Origin at all: any request that sends one is refused. */
  appOrigin?: string | null;
  trustProxy?: boolean;
  limiter?: RateLimiter;
};

/** R2: X-Forwarded-For only behind a trusted proxy; otherwise the socket's peer address. */
export function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    // AC21.4 (ADR-0014): the rightmost address is the one the single trusted proxy appended;
    // anything to its left was written by the client and never picks the rate-limit bucket.
    const forwarded = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // No Node socket (e.g. an in-process test request).
    return "unknown";
  }
}

export const rateLimited = (c: Context, retryAfter: number) => {
  c.header("Retry-After", String(retryAfter));
  return c.json({ error: "RATE_LIMITED" satisfies ApiErrorCode }, 429);
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * AC11.4: a state-changing request whose Origin is not APP_ORIGIN, or that the browser marks as
 * cross-site, is refused before any handler runs. Requests without either header (curl, server
 * scripts) pass: they carry no SameSite=Strict cookie from a foreign page. The emailed APPROVER
 * link is a GET that opens the SPA, which then posts same-origin.
 */
export function originGuard(appOrigin: string | null): MiddlewareHandler {
  return async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    const origin = c.req.header("origin");
    const crossSite = c.req.header("sec-fetch-site") === "cross-site";
    if ((origin !== undefined && origin !== appOrigin) || crossSite) {
      return c.json({ error: "FORBIDDEN_ORIGIN" satisfies ApiErrorCode }, 403);
    }
    return next();
  };
}

/**
 * AC11.3: every `/approvals/*` request counts against the client IP. AC18.2: the resend route
 * uses its own bucket (`scope`), so approver clicks and operator resends never share a count.
 */
export function ipRateLimit(
  limiter: RateLimiter,
  rule: RateRule,
  now: () => Date,
  trustProxy: boolean,
  scope: "approval" | "resend" = "approval",
): MiddlewareHandler {
  return async (c, next) => {
    const key = `${scope}:${clientIp(c, trustProxy)}`;
    const nowMs = now().getTime();
    const wait = limiter.check(key, rule, nowMs);
    if (wait > 0) return rateLimited(c, wait);
    limiter.record(key, rule, nowMs);
    return next();
  };
}

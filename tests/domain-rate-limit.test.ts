import { describe, expect, it } from "vitest";
import { type Bucket, hit, prune, retryAfterSec } from "../src/domain/rate-limit";

const RULE = { limit: 3, windowMs: 60_000 };
const T0 = 1_000_000;

function hits(n: number, at = T0): Bucket | undefined {
  let b: Bucket | undefined;
  for (let i = 0; i < n; i += 1) b = hit(b, at, RULE);
  return b;
}

describe("fixed-window rate limit (AC11.3)", () => {
  it("allows up to the limit, then answers with the seconds left in the window", () => {
    expect(retryAfterSec(hits(2), T0, RULE)).toBe(0);
    expect(retryAfterSec(hits(3), T0, RULE)).toBe(60);
    expect(retryAfterSec(hits(3), T0 + 59_001, RULE)).toBe(1);
  });

  it("a new window starts once the old one has passed (or the clock went backwards)", () => {
    const full = hits(3);
    expect(retryAfterSec(full, T0 + 60_000, RULE)).toBe(0);
    expect(hit(full, T0 + 60_000, RULE)).toEqual({
      count: 1,
      windowStartMs: T0 + 60_000,
      windowMs: 60_000,
    });
    expect(retryAfterSec(full, T0 - 1, RULE)).toBe(0);
  });

  it("prune drops stale buckets and caps the map, keeping the newest", () => {
    const buckets = new Map<string, Bucket>([
      ["stale", { count: 9, windowStartMs: T0 - 120_000, windowMs: 60_000 }],
      ["old", { count: 1, windowStartMs: T0 - 30_000, windowMs: 60_000 }],
      ["mid", { count: 1, windowStartMs: T0 - 20_000, windowMs: 60_000 }],
      ["new", { count: 1, windowStartMs: T0 - 10_000, windowMs: 60_000 }],
    ]);
    const kept = prune(buckets, T0, 2);
    expect([...kept.keys()].sort()).toEqual(["mid", "new"]);
    expect(buckets.size).toBe(4);
  });
});

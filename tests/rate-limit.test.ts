import { afterEach, describe, expect, it } from "vitest";
import { APPROVAL_RULE, LOGIN_RULE } from "../src/domain/rate-limit";
import { OPERATOR, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const T = new Date("2026-12-08T09:00:00Z");
const UNKNOWN_TOKEN = "Q".repeat(43);

afterEach(() => s.setNow(null));

const login = (ip: string, password: string, email = OPERATOR.email) =>
  h.client.auth.login.$post({ json: { email, password } }, { headers: { "x-forwarded-for": ip } });

const view = (ip: string, token = UNKNOWN_TOKEN) =>
  s.approval().$get({ param: { token } }, { headers: { "x-forwarded-for": ip } });

describe("rate limits (AC11.3, R2)", () => {
  it("AC11.3 login: past the threshold of failures the same email + IP gets 429 + Retry-After", async () => {
    s.setNow(T);
    for (let i = 0; i < LOGIN_RULE.limit; i += 1) {
      expect((await login("10.0.0.1", "wrong-password")).status).toBe(401);
    }
    // Even the right password is refused while the window is closed.
    const blocked = await login("10.0.0.1", OPERATOR.password);
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: "RATE_LIMITED" });
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(LOGIN_RULE.windowMs / 1000);
  });

  it("R2 the key is email + IP: another IP still logs in with the right password", async () => {
    s.setNow(T);
    const res = await login("10.0.0.2", OPERATOR.password);
    expect(res.status).toBe(200);
  });

  it("R2 the key is email + IP: another email from the blocked IP is not blocked", async () => {
    s.setNow(T);
    expect((await login("10.0.0.1", "wrong-password", "someone@test.local")).status).toBe(401);
  });

  it("the window passes: the blocked email + IP may try again", async () => {
    s.setNow(new Date(T.getTime() + LOGIN_RULE.windowMs));
    expect((await login("10.0.0.1", "wrong-password")).status).toBe(401);
  });

  it("a successful login clears the failures of its email + IP", async () => {
    s.setNow(T);
    for (let i = 0; i < LOGIN_RULE.limit - 1; i += 1) {
      expect((await login("10.0.0.3", "wrong-password")).status).toBe(401);
    }
    expect((await login("10.0.0.3", OPERATOR.password)).status).toBe(200);
    for (let i = 0; i < LOGIN_RULE.limit; i += 1) {
      expect((await login("10.0.0.3", "wrong-password")).status).toBe(401);
    }
  });

  it("AC11.3 approval endpoints: past the threshold one IP gets 429 + Retry-After; another IP does not", async () => {
    s.setNow(T);
    for (let i = 0; i < APPROVAL_RULE.limit; i += 1) {
      expect((await view("10.0.1.1")).status).toBe(404);
    }
    const blocked = await view("10.0.1.1");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    // POST decisions share the same IP bucket.
    const post = await s
      .approval()
      .approve.$post(
        { param: { token: UNKNOWN_TOKEN } },
        { headers: { "x-forwarded-for": "10.0.1.1" } },
      );
    expect(post.status).toBe(429);
    expect((await view("10.0.1.2")).status).toBe(404);
  });

  it("AC21.4 behind the proxy the rightmost X-Forwarded-For counts: a client-written prefix cannot pick the bucket", async () => {
    s.setNow(T);
    // The single trusted proxy appends the address it saw; whatever the client wrote comes first.
    const real = "203.0.113.7";
    for (let i = 0; i < LOGIN_RULE.limit; i += 1) {
      const spoofed = `198.51.100.${i}, ${real}`;
      expect((await login(spoofed, "wrong-password", "xff@test.local")).status).toBe(401);
    }
    expect((await login(`1.1.1.1, ${real}`, "wrong-password", "xff@test.local")).status).toBe(429);
    expect((await login(`9.9.9.9, ${real}`, "wrong-password", "xff@test.local")).status).toBe(429);
    // Another real client (another rightmost address) is a separate bucket.
    expect((await login(`1.1.1.1, 203.0.113.8`, "wrong-password", "xff@test.local")).status).toBe(
      401,
    );
  });
});

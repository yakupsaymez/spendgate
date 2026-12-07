import { tmpdir } from "node:os";
import { join } from "node:path";
import { testClient } from "hono/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { sessions } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { truncateTestTables } from "./db-guard";

// No upload happens here; the store is never written.
const unusedBlobs = createBlobStore(join(tmpdir(), "spendgate-unused-blobs"));

const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
const FINANCE = { email: "finance@test.local", password: "finance-pass-123" };

let conn: ReturnType<typeof createDb>;
let client: ReturnType<typeof testClient<ReturnType<typeof createApp>>>;

beforeAll(async () => {
  await runMigrations();
  conn = createDb();
  await truncateTestTables(conn.db, ["sessions", "users", "departments"]);
  await seed(conn.db, { operator: OPERATOR, finance: FINANCE });
  client = testClient(createApp(conn.db, new FakeLLMAdapter(new Map()), undefined, unusedBlobs));
});

afterAll(async () => {
  await conn.close();
});

function sessionCookie(res: Response): string {
  const raw = res.headers.get("set-cookie");
  if (!raw) throw new Error("no set-cookie");
  return raw.split(";")[0] as string;
}

async function login(creds: { email: string; password: string }) {
  return client.auth.login.$post({ json: creds });
}

async function me(cookie?: string, extra: Record<string, string> = {}) {
  return client.auth.me.$get(undefined, {
    headers: { ...(cookie ? { cookie } : {}), ...extra },
  });
}

describe("Slice 0 — session auth", () => {
  it("AC0.1 OPERATOR login sets HttpOnly session cookie and /auth/me returns OPERATOR", async () => {
    const res = await login(OPERATOR);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);

    const meRes = await me(sessionCookie(res));
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toMatchObject({ email: OPERATOR.email, role: "OPERATOR" });
  });

  it("AC0.2 wrong password returns 401 without a cookie", async () => {
    const res = await login({ ...OPERATOR, password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();

    const unknown = await login({ email: "nobody@test.local", password: "x" });
    expect(unknown.status).toBe(401);
    expect(unknown.headers.get("set-cookie")).toBeNull();
  });

  it("AC0.3 x-role header without cookie is rejected with 401", async () => {
    const res = await me(undefined, { "x-role": "FINANCE" });
    expect(res.status).toBe(401);
  });

  it("AC0.3 x-role header cannot override the session role", async () => {
    const cookie = sessionCookie(await login(OPERATOR));
    const res = await me(cookie, { "x-role": "FINANCE" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ role: "OPERATOR" });
  });

  it("login normalizes email whitespace and case", async () => {
    const res = await login({ ...OPERATOR, email: `  ${OPERATOR.email.toUpperCase()} ` });
    expect(res.status).toBe(200);
  });

  it("AC0.4 FINANCE login yields role FINANCE", async () => {
    const res = await login(FINANCE);
    expect(res.status).toBe(200);
    const meRes = await me(sessionCookie(res));
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toMatchObject({ role: "FINANCE" });
  });

  it("AC0.5 cookie is rejected after logout", async () => {
    const cookie = sessionCookie(await login(OPERATOR));
    expect((await me(cookie)).status).toBe(200);

    const out = await client.auth.logout.$post(undefined, { headers: { cookie } });
    expect(out.status).toBe(204);

    expect((await me(cookie)).status).toBe(401);
  });

  it("expired session is rejected with 401", async () => {
    const cookie = sessionCookie(await login(OPERATOR));
    expect((await me(cookie)).status).toBe(200);

    await conn.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });

    expect((await me(cookie)).status).toBe(401);
  });
});

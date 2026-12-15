import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterAll, beforeAll, expect } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { users } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter, type FakeScript } from "../src/server/llm/extractor";
import { truncateTestTables } from "./db-guard";
import { twoLineInvoice } from "./fixtures";

const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
export const FINANCE = { email: "finance@test.local", password: "finance-pass-123" };
export const PASSWORD = "initial-pass-1234";
export const NEW_PASSWORD = "renewed-pass-5678";

type Client = ReturnType<typeof testClient<ReturnType<typeof createApp>>>;

/** Shared state of an account-administration suite; populated in `beforeAll`. */
export const ctx = {} as {
  conn: ReturnType<typeof createDb>;
  client: Client;
  financeCookie: string;
  operatorCookie: string;
  financeId: string;
};

export const cookieOf = (res: Response) =>
  (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
export const as = (cookie: string) => ({ headers: { cookie } });
export const login = (creds: { email: string; password: string }) =>
  ctx.client.auth.login.$post({ json: creds });
export const me = (cookie: string) => ctx.client.auth.me.$get(undefined, as(cookie));
export const disable = (id: string, cookie = ctx.financeCookie) =>
  ctx.client.admin.users[":id"].disable.$post({ param: { id } }, as(cookie));
export const resetPassword = (id: string, password: string, cookie = ctx.financeCookie) =>
  ctx.client.admin.users[":id"].password.$post({ param: { id }, json: { password } }, as(cookie));
export const enable = (id: string, password: string, cookie = ctx.financeCookie) =>
  ctx.client.admin.users[":id"].enable.$post({ param: { id }, json: { password } }, as(cookie));
export const events = (query: Record<string, string>, cookie = ctx.financeCookie) =>
  ctx.client.admin.events.$get({ query }, as(cookie));
export const createUser = (json: {
  email: string;
  role: "OPERATOR" | "FINANCE";
  password: string;
}) => ctx.client.admin.users.$post({ json }, as(ctx.financeCookie));

let seq = 0;
/** A fresh account created through the API; seed accounts keep their passwords. */
export async function newUser(role: "OPERATOR" | "FINANCE") {
  seq += 1;
  const email = `user-${process.pid}-${seq}@test.local`;
  const res = await createUser({ email, role, password: PASSWORD });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { id: string };
  return { id: body.id, email, password: PASSWORD };
}

export const activeFinance = async () =>
  (
    await ctx.conn.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "FINANCE"), isNull(users.disabledAt)))
  ).length;

/** Re-enables the seed FINANCE account and signs it in again (a race may have disabled it). */
export async function restoreFinance() {
  await ctx.conn.db.update(users).set({ disabledAt: null }).where(eq(users.id, ctx.financeId));
  ctx.financeCookie = cookieOf(await login(FINANCE));
}

export function setupAdminSuite() {
  const blobRoot = mkdtempSync(join(tmpdir(), "spendgate-admin-blobs-"));
  const scripts = new Map<string, FakeScript>([
    ["ac81.pdf", { kind: "output", raw: twoLineInvoice() }],
  ]);
  beforeAll(async () => {
    await runMigrations();
    ctx.conn = createDb();
    await truncateTestTables(ctx.conn.db, ["sessions", "users", "departments", "documents"]);
    await seed(ctx.conn.db, { operator: OPERATOR, finance: FINANCE });
    const blobs = createBlobStore(blobRoot);
    ctx.client = testClient(createApp(ctx.conn.db, new FakeLLMAdapter(scripts), undefined, blobs));
    ctx.financeCookie = cookieOf(await login(FINANCE));
    ctx.operatorCookie = cookieOf(await login(OPERATOR));
    const [f] = await ctx.conn.db.select().from(users).where(eq(users.email, FINANCE.email));
    ctx.financeId = f?.id as string;
  });
  afterAll(async () => {
    // Other suites seed idempotently and never re-enable an account: leave every user active.
    await ctx.conn.db.update(users).set({ disabledAt: null });
    await ctx.conn.close();
    rmSync(blobRoot, { recursive: true, force: true });
  });
}

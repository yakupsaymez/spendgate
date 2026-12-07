import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { sessions, users } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { hashToken, purgeExpiredSessions, SESSION_COOKIE } from "../src/server/session";

// No upload happens here; the store is never written.
const unusedBlobs = createBlobStore(join(tmpdir(), "spendgate-unused-blobs"));

const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
const FINANCE = { email: "finance@test.local", password: "finance-pass-123" };

let conn: ReturnType<typeof createDb>;
let client: ReturnType<typeof testClient<ReturnType<typeof createApp>>>;
let userId: string;

beforeAll(async () => {
  await runMigrations();
  conn = createDb();
  await seed(conn.db, { operator: OPERATOR, finance: FINANCE });
  const [op] = await conn.db.select().from(users).where(eq(users.email, OPERATOR.email));
  userId = op?.id as string;
  client = testClient(createApp(conn.db, new FakeLLMAdapter(new Map()), undefined, unusedBlobs));
});

afterAll(async () => {
  await conn.close();
});

/** Inserts a session row expiring at `expiresAt`; returns its raw cookie token and stored id. */
async function insertSession(expiresAt: Date) {
  const token = randomBytes(32).toString("base64url");
  const id = hashToken(token);
  await conn.db.insert(sessions).values({ id, userId, expiresAt });
  return { token, id };
}

const remaining = async (ids: string[]) =>
  (await conn.db.select({ id: sessions.id }).from(sessions).where(inArray(sessions.id, ids))).map(
    (r) => r.id,
  );

describe("purgeExpiredSessions (AC6.1, #3)", () => {
  it("deletes expires_at <= now, keeps expires_at > now, and is idempotent", async () => {
    // A pinned instant far in the past: other suites' live sessions can never match it.
    const now = new Date("2001-02-03T04:05:06.789Z");
    const before = await insertSession(new Date(now.getTime() - 1));
    const boundary = await insertSession(now);
    const active = await insertSession(new Date(now.getTime() + 1));

    expect(await purgeExpiredSessions(conn.db, now)).toBe(2);
    expect(await remaining([before.id, boundary.id, active.id])).toEqual([active.id]);
    expect(await purgeExpiredSessions(conn.db, now)).toBe(0);
    expect(await remaining([active.id])).toEqual([active.id]);

    await conn.db.delete(sessions).where(eq(sessions.id, active.id));
  });

  it("purges exactly the sessions the auth middleware already rejects", async () => {
    const expired = await insertSession(new Date(Date.now() - 1000));
    const live = await insertSession(new Date(Date.now() + 60 * 60 * 1000));
    const me = (token: string) =>
      client.auth.me.$get(undefined, { headers: { cookie: `${SESSION_COOKIE}=${token}` } });

    expect((await me(expired.token)).status).toBe(401);
    expect((await me(live.token)).status).toBe(200);

    await purgeExpiredSessions(conn.db, new Date());

    expect(await remaining([expired.id, live.id])).toEqual([live.id]);
    expect((await me(live.token)).status).toBe(200);
  });
});

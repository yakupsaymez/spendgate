import { and, eq, inArray, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { disableUser } from "../src/server/admin-users-store";
import { startSession } from "../src/server/session";
import {
  activeFinance,
  cookieOf,
  ctx,
  disable,
  FINANCE,
  login,
  me,
  NEW_PASSWORD,
  newUser,
  resetPassword,
  restoreFinance,
  setupAdminSuite,
} from "./admin-support";

setupAdminSuite();

describe("AC8.5 — a password reset retires the old password and every old cookie", () => {
  it("old password 401, new password 200, old cookie 401", async () => {
    const u = await newUser("OPERATOR");
    const old = cookieOf(await login(u));
    const res = await resetPassword(u.id, NEW_PASSWORD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ endedOwnSession: false });
    expect((await me(old)).status).toBe(401);
    expect((await login(u)).status).toBe(401);
    expect((await login({ email: u.email, password: NEW_PASSWORD })).status).toBe(200);
    expect((await resetPassword(u.id, "short")).status).toBe(400);
  });

  it("a disabled account's password cannot be reset (409 USER_DISABLED)", async () => {
    const u = await newUser("OPERATOR");
    await disable(u.id);
    const res = await resetPassword(u.id, NEW_PASSWORD);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "USER_DISABLED" });
  });

  it("resetting one's own password ends one's own session too", async () => {
    const f = await newUser("FINANCE");
    const cookie = cookieOf(await login(f));
    const res = await resetPassword(f.id, NEW_PASSWORD, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ endedOwnSession: true });
    expect(res.headers.get("set-cookie") ?? "").toMatch(/sg_session=;/);
    expect((await me(cookie)).status).toBe(401);
  });

  it("a login verified against a hash that changes before its session is written gets none", async () => {
    const u = await newUser("OPERATOR");
    const row = async () =>
      (
        await ctx.conn.db
          .select({ id: users.id, passwordHash: users.passwordHash })
          .from(users)
          .where(eq(users.id, u.id))
      )[0] as { id: string; passwordHash: string };
    const current = await row();
    expect(await startSession(ctx.conn.db, current)).not.toBeNull();

    // (a) The reset commits between verification and the session insert.
    await resetPassword(u.id, NEW_PASSWORD);
    expect(await startSession(ctx.conn.db, current)).toBeNull();

    // (b) The reset is still uncommitted while the session insert runs: it must wait, then refuse.
    const stale = await row();
    const other = createDb();
    let locked!: () => void;
    let release!: () => void;
    const isLocked = new Promise<void>((r) => (locked = r));
    const gate = new Promise<void>((r) => (release = r));
    const reset = other.db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash: "scrypt$AA==$AA==" }).where(eq(users.id, u.id));
      locked();
      await gate;
    });
    await isLocked;
    const pending = startSession(ctx.conn.db, stale);
    await new Promise((r) => setTimeout(r, 100));
    release();
    await reset;
    expect(await pending).toBeNull();
    await other.close();
  });
});

describe("AC8.3 — the last active FINANCE account cannot be disabled", () => {
  it("disabling oneself while other FINANCE accounts are active ends one's own session", async () => {
    const f = await newUser("FINANCE");
    const cookie = cookieOf(await login(f));
    const res = await disable(f.id, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ endedOwnSession: true });
    expect(res.headers.get("set-cookie") ?? "").toMatch(/sg_session=;/);
    expect((await me(cookie)).status).toBe(401);
  });

  it("store race: two concurrent disables of the last two FINANCE accounts leave exactly one", async () => {
    const b = await newUser("FINANCE");
    const pair = [ctx.financeId, b.id];
    await ctx.conn.db
      .update(users)
      .set({ disabledAt: new Date() })
      .where(and(eq(users.role, "FINANCE"), isNull(users.disabledAt)));
    for (let i = 0; i < 10; i += 1) {
      await ctx.conn.db.update(users).set({ disabledAt: null }).where(inArray(users.id, pair));
      const results = await Promise.all([
        disableUser(ctx.conn.db, ctx.financeId, ctx.financeId),
        disableUser(ctx.conn.db, b.id, ctx.financeId),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "LAST_FINANCE_ADMIN" }]);
      expect(await activeFinance()).toBe(1);
    }
  });

  it("HTTP race: A disables B while B disables A; one wins and one FINANCE stays active", async () => {
    // The store race may have disabled the seed account (and dropped its cookie): restore it.
    await restoreFinance();
    const b = await newUser("FINANCE");
    await ctx.conn.db
      .update(users)
      .set({ disabledAt: new Date() })
      .where(eq(users.role, "FINANCE"));
    await ctx.conn.db
      .update(users)
      .set({ disabledAt: null })
      .where(inArray(users.id, [ctx.financeId, b.id]));
    const cookieA = cookieOf(await login(FINANCE));
    const cookieB = cookieOf(await login(b));
    const results = await Promise.all([disable(b.id, cookieA), disable(ctx.financeId, cookieB)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([401, 409]).toContain(statuses[1]);
    const loser = results.find((r) => r.status === 409);
    if (loser) expect(await loser.json()).toEqual({ error: "LAST_FINANCE_ADMIN" });
    expect(await activeFinance()).toBe(1);
  });

  it("the single active FINANCE account is refused with 409 LAST_FINANCE_ADMIN", async () => {
    await ctx.conn.db
      .update(users)
      .set({ disabledAt: new Date() })
      .where(eq(users.role, "FINANCE"));
    await ctx.conn.db.update(users).set({ disabledAt: null }).where(eq(users.id, ctx.financeId));
    const cookie = cookieOf(await login(FINANCE));
    const res = await disable(ctx.financeId, cookie);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "LAST_FINANCE_ADMIN" });
    expect((await me(cookie)).status).toBe(200);
  });
});

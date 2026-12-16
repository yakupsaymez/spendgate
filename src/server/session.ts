import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { Role } from "../contracts/auth";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";

export const SESSION_COOKIE = "sg_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export type SessionUser = { id: string; email: string; role: Role };
/** `requestId`: set first by `requestLog` (ADR-0014), so every handler and `onError` can read it. */
export type Env = { Variables: { user: SessionUser; sessionId: string; requestId: string } };

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The active account behind a raw session cookie, or undefined (expired, unknown or disabled). */
export async function findSessionUser(db: Db, token: string): Promise<SessionUser | undefined> {
  const [row] = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.id, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
        // AC8.2: a disabled account is refused even if a session row survived.
        isNull(users.disabledAt),
      ),
    );
  return row;
}

export function createAuth(db: Db) {
  // Identity comes only from the server-side session row; client headers such as x-role are ignored.
  const requireSession = createMiddleware<Env>(async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) return c.json({ error: "UNAUTHENTICATED" satisfies ApiErrorCode }, 401);
    const row = await findSessionUser(db, token);
    if (!row) return c.json({ error: "UNAUTHENTICATED" satisfies ApiErrorCode }, 401);
    c.set("user", row);
    c.set("sessionId", hashToken(token));
    await next();
  });

  /** Must run after `requireSession`. */
  const requireRole = (role: Role) =>
    createMiddleware<Env>(async (c, next) => {
      if (c.get("user").role !== role)
        return c.json({ error: "FORBIDDEN" satisfies ApiErrorCode }, 403);
      await next();
    });

  return { requireSession, requireRole };
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * AC8.2/AC8.5: writes a session for a password verified outside any lock. FOR SHARE conflicts with
 * the row lock a password reset or a disable takes, so a reset that commits first makes this
 * re-read refuse, and one that starts later waits for this commit and then deletes the new row.
 * Returns null when the verified hash is stale or the account is disabled.
 */
export function startSession(db: Db, user: { id: string; passwordHash: string }) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ passwordHash: users.passwordHash, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, user.id))
      .for("share");
    if (!row || row.passwordHash !== user.passwordHash || row.disabledAt !== null) return null;
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await tx.insert(sessions).values({ id: hashToken(token), userId: user.id, expiresAt });
    return { token, expiresAt };
  });
}

/**
 * #3: deletes every session `requireSession` already rejects (`expires_at <= now` is the exact
 * complement of its `expires_at > now`). Idempotent; returns the number of rows deleted.
 */
export async function purgeExpiredSessions(db: Db, now: Date): Promise<number> {
  const result = await db.delete(sessions).where(lte(sessions.expiresAt, now));
  return result.count;
}

import { createHash } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { Role } from "../contracts/auth";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";

export const SESSION_COOKIE = "sg_session";

type SessionUser = { id: string; email: string; role: Role };
export type Env = { Variables: { user: SessionUser; sessionId: string } };

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createAuth(db: Db) {
  // Identity comes only from the server-side session row; client headers such as x-role are ignored.
  const requireSession = createMiddleware<Env>(async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) return c.json({ error: "UNAUTHENTICATED" satisfies ApiErrorCode }, 401);
    const sessionId = hashToken(token);
    const [row] = await db
      .select({ id: users.id, email: users.email, role: users.role })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())));
    if (!row) return c.json({ error: "UNAUTHENTICATED" satisfies ApiErrorCode }, 401);
    c.set("user", row);
    c.set("sessionId", sessionId);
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
 * #3: deletes every session `requireSession` already rejects (`expires_at <= now` is the exact
 * complement of its `expires_at > now`). Idempotent; returns the number of rows deleted.
 */
export async function purgeExpiredSessions(db: Db, now: Date): Promise<number> {
  const result = await db.delete(sessions).where(lte(sessions.expiresAt, now));
  return result.count;
}

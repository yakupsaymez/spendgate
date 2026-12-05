import { createHash, randomBytes } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import { and, eq, gt } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { loginInputSchema, type Role } from "../contracts/auth";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import { verifyPassword } from "./password";

const SESSION_COOKIE = "sg_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
// Equalizes timing between unknown-email and wrong-password paths.
const DUMMY_HASH =
  "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

type SessionUser = { id: string; email: string; role: Role };
type Env = { Variables: { user: SessionUser; sessionId: string } };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createApp(db: Db) {
  // Identity comes only from the server-side session row; client headers such as x-role are ignored.
  const requireSession = createMiddleware<Env>(async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) return c.json({ error: "UNAUTHENTICATED" }, 401);
    const sessionId = hashToken(token);
    const [row] = await db
      .select({ id: users.id, email: users.email, role: users.role })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())));
    if (!row) return c.json({ error: "UNAUTHENTICATED" }, 401);
    c.set("user", row);
    c.set("sessionId", sessionId);
    await next();
  });

  const routes = new Hono<Env>()
    .post("/auth/login", zValidator("json", loginInputSchema), async (c) => {
      const { email, password } = c.req.valid("json");
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !ok) return c.json({ error: "INVALID_CREDENTIALS" }, 401);

      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      await db.insert(sessions).values({ id: hashToken(token), userId: user.id, expiresAt });
      setCookie(c, SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "Strict",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        expires: expiresAt,
      });
      return c.json({ email: user.email, role: user.role }, 200);
    })
    .post("/auth/logout", requireSession, async (c) => {
      await db.delete(sessions).where(eq(sessions.id, c.get("sessionId")));
      deleteCookie(c, SESSION_COOKIE, { path: "/" });
      return c.body(null, 204);
    })
    .get("/auth/me", requireSession, (c) => {
      const { email, role } = c.get("user");
      return c.json({ email, role }, 200);
    });

  return routes;
}

export type AppType = ReturnType<typeof createApp>;

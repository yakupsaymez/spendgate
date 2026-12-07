import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { loginInputSchema } from "../contracts/auth";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import { adminRoutes } from "./admin";
import type { BlobStore } from "./blob-store";
import { budgetRoutes } from "./budget";
import { readModelRoutes } from "./desk";
import { documentRoutes } from "./documents";
import type { LLMExtractorPort } from "./llm/extractor";
import { verifyPassword } from "./password";
import { createAuth, type Env, SESSION_COOKIE, startSession } from "./session";

// Equalizes timing between unknown-email and wrong-password paths.
const DUMMY_HASH =
  "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

/**
 * `now` is the request-time clock (A5: injected, so SLA tests can pin it); `blobs` is the uploaded
 * file store (Slice 9), whose root follows the database so dev and test never share files.
 */
export function createApp(
  db: Db,
  extractor: LLMExtractorPort,
  now: () => Date = () => new Date(),
  blobs: BlobStore,
) {
  const auth = createAuth(db);
  const { requireSession } = auth;

  const routes = new Hono<Env>()
    .post("/auth/login", zValidator("json", loginInputSchema), async (c) => {
      const { email, password } = c.req.valid("json");
      const [user] = await db.select().from(users).where(eq(users.email, email));
      // A disabled account is verified too, so its answer takes as long and says the same (AC8.2).
      const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
      const started = user && ok ? await startSession(db, user) : null;
      if (!user || !started) {
        return c.json({ error: "INVALID_CREDENTIALS" satisfies ApiErrorCode }, 401);
      }
      const { token, expiresAt } = started;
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
    })
    .route("/", documentRoutes(db, extractor, auth, { blobs, now }))
    .route("/", budgetRoutes(db, auth, now))
    .route("/", readModelRoutes(db, auth))
    .route("/admin", adminRoutes(db, auth));

  return routes;
}

export type AppType = ReturnType<typeof createApp>;

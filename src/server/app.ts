import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { loginInputSchema } from "../contracts/auth";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import { APPROVAL_RULE, LOGIN_RULE, RESEND_RULE } from "../domain/rate-limit";
import { adminRoutes } from "./admin";
import type { BlobStore } from "./blob-store";
import { budgetRoutes } from "./budget";
import { readModelRoutes } from "./desk";
import { documentRoutes } from "./documents";
import type { TrustStore } from "./einvoice/signature/chain";
import { buildTrustStore } from "./einvoice/signature/roots";
import { fileResponsePolicy } from "./file-error-page";
import type { LLMExtractorPort } from "./llm/extractor";
import { log, requestLog } from "./log";
import { describeError } from "./log-safe";
import { type HealthDetail, healthRoutes } from "./ops";
import { verifyPassword } from "./password";
import {
  clientIp,
  createRateLimiter,
  ipRateLimit,
  originGuard,
  rateLimited,
  type SecurityOptions,
} from "./security";
import { createAuth, type Env, SESSION_COOKIE, startSession } from "./session";

// Equalizes timing between unknown-email and wrong-password paths.
const DUMMY_HASH =
  "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

/**
 * `now` is the request-time clock (A5: injected, so SLA tests can pin it); `blobs` is the uploaded
 * file store (Slice 9), whose root follows the database so dev and test never share files.
 * `security` (Slice 11): the trusted origin, proxy trust and the rate-limit store the worker prunes.
 * `intake.companyTaxId` (ADR-0010 §6): the e-Fatura recipient; unset → RECIPIENT_UNCONFIGURED.
 * `intake.trustStore` (ADR-0016 §9): the signature roots; unset → the pinned KamuSM list only.
 * `health` (ADR-0015 §6): the /healthz detail; index.ts passes `healthDetail(env)`.
 */
export function createApp(
  db: Db,
  extractor: LLMExtractorPort,
  now: () => Date = () => new Date(),
  blobs: BlobStore,
  security: SecurityOptions = {},
  intake: { companyTaxId?: string; trustStore?: TrustStore } = {},
  health?: HealthDetail,
) {
  const auth = createAuth(db);
  // ADR-0016 §10: without a store given, the pinned list alone (a mismatch refuses the start).
  const trustStore = intake.trustStore ?? buildTrustStore();
  const { requireSession } = auth;
  const { appOrigin = null, trustProxy = false, limiter = createRateLimiter() } = security;

  const routes = new Hono<Env>()
    // First, so refusals (403, 429) and errors are logged too (AC21.5).
    .use("*", requestLog)
    .use("*", originGuard(appOrigin))
    .use("/documents/:id/file", fileResponsePolicy)
    .use("/approvals/*", ipRateLimit(limiter, APPROVAL_RULE, now, trustProxy))
    .use("/documents/:id/resend", ipRateLimit(limiter, RESEND_RULE, now, trustProxy, "resend"))
    .post("/auth/login", zValidator("json", loginInputSchema), async (c) => {
      const { email, password } = c.req.valid("json");
      // AC11.3 / R2: failures count per email + IP, so one attacker cannot lock others out.
      const limitKey = `login:${email}|${clientIp(c, trustProxy)}`;
      const wait = limiter.check(limitKey, LOGIN_RULE, now().getTime());
      if (wait > 0) return rateLimited(c, wait);
      const [user] = await db.select().from(users).where(eq(users.email, email));
      // A disabled account is verified too, so its answer takes as long and says the same (AC8.2).
      const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
      const started = user && ok ? await startSession(db, user) : null;
      if (!user || !started) {
        limiter.record(limitKey, LOGIN_RULE, now().getTime());
        return c.json({ error: "INVALID_CREDENTIALS" satisfies ApiErrorCode }, 401);
      }
      limiter.clear(limitKey);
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
    .route("/", documentRoutes(db, extractor, auth, { blobs, now }, { ...intake, trustStore }))
    .route("/", budgetRoutes(db, auth, now))
    .route("/", readModelRoutes(db, auth, now))
    .route("/", healthRoutes(db, blobs, health))
    .route("/admin", adminRoutes(db, auth));

  // ADR-0013 §8: Hono's default handler prints the whole error, and a Drizzle error's message
  // carries the query parameters (e-mail, TCKN). Log class and code only; the answer stays 500.
  routes.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    log("error", "request.failed", { requestId: c.get("requestId"), err: describeError(err) });
    return c.text("Internal Server Error", 500);
  });

  return routes;
}

export type AppType = ReturnType<typeof createApp>;

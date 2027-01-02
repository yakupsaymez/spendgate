import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import {
  adminEventPageSchema,
  adminIdParamSchema,
  createUserSchema,
  departmentInputSchema,
  departmentUpdateSchema,
  resetPasswordSchema,
  sameApprovers,
} from "../contracts/admin";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import {
  archiveDepartment,
  createDepartment,
  listDepartments,
  unarchiveDepartment,
  updateDepartment,
} from "./admin-departments-store";
import { listAdminEvents } from "./admin-events";
import { createUser, disableUser, enableUser, listUsers, resetPassword } from "./admin-users-store";
import { type Auth, type Env, SESSION_COOKIE } from "./session";

/**
 * FINANCE administration of departments, approvers and accounts (Slice 8, ADR-0004 §4); every
 * action is written to `admin_events` in its own transaction (Slice 19, ADR-0012).
 */
export function adminRoutes(db: Db, auth: Auth) {
  const idParam = zValidator("param", adminIdParamSchema);
  const departmentBody = zValidator("json", departmentInputSchema);
  const passwordBody = zValidator("json", resetPasswordSchema);
  // AC18.8: a well-formed body that breaks a business rule is unprocessable, not malformed.
  const sameApproverError = (c: Context) =>
    c.json({ error: "BACKUP_SAME_AS_PRIMARY" satisfies ApiErrorCode }, 422);
  const failure = (c: Context, error: ApiErrorCode) =>
    c.json({ error }, error === "NOT_FOUND" ? 404 : 409);

  return (
    new Hono<Env>()
      .use("*", auth.requireSession, auth.requireRole("FINANCE"))
      .get("/users", async (c) => c.json(await listUsers(db), 200))
      .post("/users", zValidator("json", createUserSchema), async (c) => {
        const outcome = await createUser(db, c.get("user").id, c.req.valid("json"));
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        return c.json(outcome.user, 201);
      })
      .post("/users/:id/password", idParam, passwordBody, async (c) => {
        const { id } = c.req.valid("param");
        const actorId = c.get("user").id;
        const outcome = await resetPassword(db, id, actorId, c.req.valid("json").password);
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        // The caller's own cookie died with the reset: tell the browser too.
        if (outcome.endedOwnSession) deleteCookie(c, SESSION_COOKIE, { path: "/" });
        return c.json({ endedOwnSession: outcome.endedOwnSession }, 200);
      })
      .post("/users/:id/disable", idParam, async (c) => {
        const outcome = await disableUser(db, c.req.valid("param").id, c.get("user").id);
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        if (outcome.endedOwnSession) deleteCookie(c, SESSION_COOKIE, { path: "/" });
        return c.json({ user: outcome.user, endedOwnSession: outcome.endedOwnSession }, 200);
      })
      // AC19.4: re-enabling always sets a new password (ADR-0012 §7).
      .post("/users/:id/enable", idParam, passwordBody, async (c) => {
        const { id } = c.req.valid("param");
        const outcome = await enableUser(db, id, c.get("user").id, c.req.valid("json").password);
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        return c.json(outcome.user, 200);
      })
      .get("/departments", async (c) => c.json(await listDepartments(db), 200))
      .post("/departments", departmentBody, async (c) => {
        const input = c.req.valid("json");
        if (sameApprovers(input)) return sameApproverError(c);
        const outcome = await createDepartment(db, c.get("user").id, input);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        return c.json(outcome.department, 201);
      })
      .put("/departments/:id", idParam, zValidator("json", departmentUpdateSchema), async (c) => {
        const input = c.req.valid("json");
        if (sameApprovers(input)) return sameApproverError(c);
        const { id } = c.req.valid("param");
        const outcome = await updateDepartment(db, id, c.get("user").id, input);
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        return c.json(outcome.department, 200);
      })
      .post("/departments/:id/archive", idParam, async (c) => {
        const outcome = await archiveDepartment(db, c.req.valid("param").id, c.get("user").id);
        if (!outcome.ok) return failure(c, outcome.error);
        return c.json(outcome.department, 200);
      })
      // AC19.5: restore an archived department (ADR-0012 §8).
      .post("/departments/:id/unarchive", idParam, async (c) => {
        const outcome = await unarchiveDepartment(db, c.req.valid("param").id, c.get("user").id);
        if (!outcome.ok) return failure(c, outcome.error);
        return c.json(outcome.department, 200);
      })
      // AC19.6: paged, filterable trail; OPERATOR gets 403 from the middleware above.
      .get("/events", zValidator("query", adminEventPageSchema), async (c) =>
        c.json(await listAdminEvents(db, c.req.valid("query")), 200),
      )
  );
}

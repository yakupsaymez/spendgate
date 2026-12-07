import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import {
  adminIdParamSchema,
  createUserSchema,
  departmentInputSchema,
  resetPasswordSchema,
} from "../contracts/admin";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import {
  archiveDepartment,
  createDepartment,
  createUser,
  disableUser,
  listDepartments,
  listUsers,
  resetPassword,
  updateDepartment,
} from "./admin-store";
import { type Auth, type Env, SESSION_COOKIE } from "./session";

/** FINANCE administration of departments, approvers and accounts (Slice 8, ADR-0004 §4). */
export function adminRoutes(db: Db, auth: Auth) {
  const idParam = zValidator("param", adminIdParamSchema);

  return new Hono<Env>()
    .use("*", auth.requireSession, auth.requireRole("FINANCE"))
    .get("/users", async (c) => c.json(await listUsers(db), 200))
    .post("/users", zValidator("json", createUserSchema), async (c) => {
      const outcome = await createUser(db, c.req.valid("json"));
      if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
      return c.json(outcome.user, 201);
    })
    .post("/users/:id/password", idParam, zValidator("json", resetPasswordSchema), async (c) => {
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
    .get("/departments", async (c) => c.json(await listDepartments(db), 200))
    .post("/departments", zValidator("json", departmentInputSchema), async (c) => {
      const outcome = await createDepartment(db, c.req.valid("json"));
      if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
      return c.json(outcome.department, 201);
    })
    .put("/departments/:id", idParam, zValidator("json", departmentInputSchema), async (c) => {
      const outcome = await updateDepartment(db, c.req.valid("param").id, c.req.valid("json"));
      if (!outcome.ok && outcome.error === "NOT_FOUND")
        return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
      if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
      return c.json(outcome.department, 200);
    })
    .post("/departments/:id/archive", idParam, async (c) => {
      const outcome = await archiveDepartment(db, c.req.valid("param").id);
      if (!outcome.ok && outcome.error === "NOT_FOUND")
        return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
      if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
      return c.json(outcome.department, 200);
    });
}

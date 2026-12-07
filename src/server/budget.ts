import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  approvalTokenParamSchema,
  envelopeIdParamSchema,
  envelopeInputSchema,
  reverseInputSchema,
} from "../contracts/budget";
import { documentIdParamSchema } from "../contracts/documents";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { decideToken, readApproval } from "./approval-store";
import { closePeriod, listEnvelopes, setLimit, submitDocument } from "./budget-store";
import { loadDetail } from "./document-read";
import type { Auth, Env } from "./session";
import { reverseDocument } from "./sla-store";

/** L4: a missing or blank reversal reason is unprocessable (422), not a malformed request. */
const reverseBody = zValidator("json", reverseInputSchema, (result, c) => {
  if (!result.success) return c.json({ error: "REASON_REQUIRED" satisfies ApiErrorCode }, 422);
});

export function budgetRoutes(db: Db, auth: Auth, now: () => Date) {
  const { requireSession, requireRole } = auth;
  const tokenParam = zValidator("param", approvalTokenParamSchema);

  // Approval routes take no session: the single-use token is the APPROVER's only credential.
  const decide = (decision: "APPROVE" | "REJECT") =>
    new Hono().post("/", tokenParam, async (c) => {
      const outcome = await decideToken(db, c.req.valid("param").token, decision, now());
      if (outcome === "NOT_FOUND") return c.json({ error: outcome satisfies ApiErrorCode }, 404);
      if (outcome === "GONE") return c.json({ error: "TOKEN_GONE" satisfies ApiErrorCode }, 410);
      return c.json({ status: decision === "APPROVE" ? "POSTED" : "REJECTED" }, 200);
    });

  return new Hono<Env>()
    .get("/envelopes", requireSession, async (c) => c.json(await listEnvelopes(db), 200))
    .put(
      "/envelopes",
      requireSession,
      requireRole("FINANCE"),
      zValidator("json", envelopeInputSchema),
      async (c) => {
        const outcome = await setLimit(db, c.req.valid("json"));
        if (outcome === "UNKNOWN_DEPARTMENT")
          return c.json({ error: outcome satisfies ApiErrorCode }, 422);
        if (
          outcome === "LIMIT_BELOW_COMMITTED" ||
          outcome === "DEPARTMENT_ARCHIVED" ||
          outcome === "PERIOD_CLOSED"
        )
          return c.json({ error: outcome satisfies ApiErrorCode }, 409);
        return c.json(await listEnvelopes(db), 200);
      },
    )
    .post(
      "/envelopes/:id/close",
      requireSession,
      requireRole("FINANCE"),
      zValidator("param", envelopeIdParamSchema),
      async (c) => {
        const id = c.req.valid("param").id;
        const outcome = await closePeriod(db, id, c.get("user").id, now());
        if (outcome === "NOT_FOUND") return c.json({ error: outcome satisfies ApiErrorCode }, 404);
        if (outcome !== "OK") return c.json({ error: outcome satisfies ApiErrorCode }, 409);
        return c.json(await listEnvelopes(db), 200);
      },
    )
    .post(
      "/documents/:id/submit",
      requireSession,
      requireRole("OPERATOR"),
      zValidator("param", documentIdParamSchema),
      async (c) => {
        const { id } = c.req.valid("param");
        const outcome = await submitDocument(db, id, c.get("user").id, now());
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error satisfies ApiErrorCode }, 409);
        // A2: the raw link leaves the server only in this response.
        return c.json(
          { approvalLink: outcome.approvalLink, document: await loadDetail(db, id) },
          200,
        );
      },
    )
    .post(
      "/documents/:id/reverse",
      requireSession,
      requireRole("FINANCE"),
      zValidator("param", documentIdParamSchema),
      reverseBody,
      async (c) => {
        const { id } = c.req.valid("param");
        const { reason } = c.req.valid("json");
        const outcome = await reverseDocument(db, id, c.get("user").id, reason);
        if (outcome === "NOT_FOUND") return c.json({ error: outcome satisfies ApiErrorCode }, 404);
        if (outcome === "INVALID_TRANSITION")
          return c.json({ error: outcome satisfies ApiErrorCode }, 409);
        return c.json(await loadDetail(db, id), 200);
      },
    )
    .get("/approvals/:token", tokenParam, async (c) => {
      const view = await readApproval(db, c.req.valid("param").token, now());
      if (view === "NOT_FOUND") return c.json({ error: view satisfies ApiErrorCode }, 404);
      if (view === "GONE") return c.json({ error: "TOKEN_GONE" satisfies ApiErrorCode }, 410);
      return c.json(view, 200);
    })
    .route("/approvals/:token/approve", decide("APPROVE"))
    .route("/approvals/:token/reject", decide("REJECT"));
}

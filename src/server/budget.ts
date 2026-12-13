import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  approvalTokenParamSchema,
  envelopeIdParamSchema,
  envelopeInputSchema,
  resendInputSchema,
  reverseInputSchema,
} from "../contracts/budget";
import { documentIdParamSchema } from "../contracts/documents";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { decideToken, readApproval } from "./approval-store";
import { closePeriod, listEnvelopes, setLimit, submitDocument } from "./budget-store";
import { loadDetail } from "./document-read";
import { resendApprovalLink } from "./resend-store";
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
        // A2: the raw links leave the server only in this response. `approvalLink` is the
        // primary's (v2 shape, AC18.7); `links` names every recipient (AC18.4).
        return c.json(
          {
            approvalLink: outcome.approvalLink,
            links: outcome.links,
            document: await loadDetail(db, id),
          },
          200,
        );
      },
    )
    .post(
      "/documents/:id/resend",
      requireSession,
      requireRole("OPERATOR"),
      zValidator("param", documentIdParamSchema),
      zValidator("json", resendInputSchema),
      async (c) => {
        const { id } = c.req.valid("param");
        const { role } = c.req.valid("json");
        const outcome = await resendApprovalLink(db, id, role, c.get("user").id, now());
        if (outcome.ok) {
          // ADR-0011 / AC18.3: the new raw link leaves the server only in this response.
          return c.json({ link: outcome.link, document: await loadDetail(db, id) }, 200);
        }
        if (outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error satisfies ApiErrorCode }, 404);
        const code: ApiErrorCode =
          outcome.error === "EXPIRED"
            ? "RESERVATION_EXPIRED"
            : outcome.error === "NOT_RESERVED"
              ? "INVALID_TRANSITION"
              : outcome.error;
        return c.json({ error: code }, 409);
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

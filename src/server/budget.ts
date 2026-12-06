import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { approvalTokenParamSchema, envelopeInputSchema } from "../contracts/budget";
import { documentIdParamSchema } from "../contracts/documents";
import type { Db } from "../db/client";
import { decideToken, listEnvelopes, readApproval, setLimit, submitDocument } from "./budget-store";
import { loadDetail } from "./document-store";
import type { Auth, Env } from "./session";

export function budgetRoutes(db: Db, auth: Auth) {
  const { requireSession, requireRole } = auth;
  const tokenParam = zValidator("param", approvalTokenParamSchema);

  // Approval routes take no session: the single-use token is the APPROVER's only credential.
  const decide = (decision: "APPROVE" | "REJECT") =>
    new Hono().post("/", tokenParam, async (c) => {
      const outcome = await decideToken(db, c.req.valid("param").token, decision, new Date());
      if (outcome === "NOT_FOUND") return c.json({ error: outcome }, 404);
      if (outcome === "GONE") return c.json({ error: "TOKEN_GONE" }, 410);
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
        if (outcome === "UNKNOWN_DEPARTMENT") return c.json({ error: outcome }, 422);
        if (outcome === "LIMIT_BELOW_COMMITTED") return c.json({ error: outcome }, 409);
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
        const outcome = await submitDocument(db, id, c.get("user").id, new Date());
        if (!outcome.ok && outcome.error === "NOT_FOUND")
          return c.json({ error: outcome.error }, 404);
        if (!outcome.ok) return c.json({ error: outcome.error }, 409);
        // A2: the raw link leaves the server only in this response.
        return c.json(
          { approvalLink: outcome.approvalLink, document: await loadDetail(db, id) },
          200,
        );
      },
    )
    .get("/approvals/:token", tokenParam, async (c) => {
      const view = await readApproval(db, c.req.valid("param").token, new Date());
      if (view === "NOT_FOUND") return c.json({ error: view }, 404);
      if (view === "GONE") return c.json({ error: "TOKEN_GONE" }, 410);
      return c.json(view, 200);
    })
    .route("/approvals/:token/approve", decide("APPROVE"))
    .route("/approvals/:token/reject", decide("REJECT"));
}

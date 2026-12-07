import { zValidator } from "@hono/zod-validator";
import { asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  documentFieldsSchema,
  documentIdParamSchema,
  uploadFormSchema,
} from "../contracts/documents";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { auditEvents, departments, documents } from "../db/schema";
import { canDiscard } from "../domain/document";
import { lockDepartment } from "./department-guard";
import { correctDocument, loadDetail, persistExtraction } from "./document-store";
import type { ExtractionResult, LLMExtractorPort } from "./llm/extractor";
import type { Auth, Env } from "./session";

const safeExtract = (extractor: LLMExtractorPort, file: File) =>
  file
    .arrayBuffer()
    .then((buf) =>
      extractor.extract({ fileName: file.name, mimeType: file.type, bytes: new Uint8Array(buf) }),
    )
    .catch((): ExtractionResult => ({ ok: false, reason: "PROVIDER_ERROR" }));

export function documentRoutes(db: Db, extractor: LLMExtractorPort, auth: Auth) {
  const { requireSession, requireRole } = auth;
  const operatorOnly = requireRole("OPERATOR");
  const idParam = zValidator("param", documentIdParamSchema);

  return (
    new Hono<Env>()
      // Every department, archived ones included: history and audit trails still resolve their names.
      .get("/departments", requireSession, async (c) => {
        const rows = await db
          .select({
            id: departments.id,
            name: departments.name,
            archivedAt: departments.archivedAt,
          })
          .from(departments)
          .orderBy(asc(departments.name));
        return c.json(rows, 200);
      })
      .get("/documents", requireSession, async (c) => {
        const rows = await db
          .select({
            id: documents.id,
            fileName: documents.fileName,
            status: documents.status,
            quarantineReason: documents.quarantineReason,
            netMinor: documents.netMinor,
            manuallyCorrected: documents.manuallyCorrected,
            createdAt: documents.createdAt,
          })
          .from(documents)
          .orderBy(desc(documents.createdAt))
          .limit(200);
        return c.json(rows, 200);
      })
      .get("/documents/:id", requireSession, idParam, async (c) => {
        const detail = await loadDetail(db, c.req.valid("param").id);
        if (!detail) return c.json({ error: "NOT_FOUND" satisfies ApiErrorCode }, 404);
        return c.json(detail, 200);
      })
      .post(
        "/documents",
        requireSession,
        operatorOnly,
        zValidator("form", uploadFormSchema),
        async (c) => {
          const { departmentId, file } = c.req.valid("form");
          // Pre-check before any AI work; persistExtraction re-checks under lock (AC8.4).
          const department = await lockDepartment(db, departmentId);
          if (department === "UNKNOWN_DEPARTMENT") {
            return c.json({ error: department satisfies ApiErrorCode }, 422);
          }
          if (department === "DEPARTMENT_ARCHIVED") {
            return c.json({ error: department satisfies ApiErrorCode }, 409);
          }
          // The extractor runs outside any transaction; only its validated outcome is persisted.
          const result = await safeExtract(extractor, file);
          const base = { departmentId, uploadedBy: c.get("user").id, fileName: file.name };
          const persisted = await persistExtraction(db, base, result);
          if (!persisted.ok) return c.json({ error: persisted.error satisfies ApiErrorCode }, 409);
          return c.json(await loadDetail(db, persisted.id), 201);
        },
      )
      .post(
        "/documents/:id/correct",
        requireSession,
        operatorOnly,
        idParam,
        zValidator("json", documentFieldsSchema),
        async (c) => {
          const { id } = c.req.valid("param");
          const input = c.req.valid("json");
          const actorId = c.get("user").id;
          const outcome = await correctDocument(db, id, input, actorId);
          if (outcome === "NOT_FOUND")
            return c.json({ error: outcome satisfies ApiErrorCode }, 404);
          if (outcome === "INVALID_TRANSITION" || outcome === "DEPARTMENT_ARCHIVED")
            return c.json({ error: outcome satisfies ApiErrorCode }, 409);
          if (outcome === "UNKNOWN_DEPARTMENT")
            return c.json({ error: outcome satisfies ApiErrorCode }, 422);
          return c.json(await loadDetail(db, id), 200);
        },
      )
      .post("/documents/:id/discard", requireSession, operatorOnly, idParam, async (c) => {
        const { id } = c.req.valid("param");
        const actorId = c.get("user").id;
        const outcome = await db.transaction(async (tx) => {
          const [doc] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
          if (!doc) return "NOT_FOUND" as const;
          if (!canDiscard(doc)) return "INVALID_TRANSITION" as const;
          await tx.update(documents).set({ status: "DISCARDED" }).where(eq(documents.id, id));
          await tx.insert(auditEvents).values({
            documentId: id,
            actorId,
            event: "DISCARDED",
            before: { status: doc.status, quarantineReason: doc.quarantineReason },
            after: { status: "DISCARDED" },
          });
          return "OK" as const;
        });
        if (outcome === "NOT_FOUND") return c.json({ error: outcome satisfies ApiErrorCode }, 404);
        if (outcome === "INVALID_TRANSITION")
          return c.json({ error: outcome satisfies ApiErrorCode }, 409);
        return c.json(await loadDetail(db, id), 200);
      })
  );
}

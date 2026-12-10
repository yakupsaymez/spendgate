import { zValidator } from "@hono/zod-validator";
import { asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  documentFieldsSchema,
  documentIdParamSchema,
  MAX_UPLOAD_BYTES,
  uploadFormSchema,
} from "../contracts/documents";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { auditEvents, departments, documents } from "../db/schema";
import { canDiscard } from "../domain/document";
import { lockDepartment } from "./department-guard";
import { correctDocument } from "./document-correct";
import { type FileDeps, serveDocumentFile } from "./document-file";
import { loadDetail } from "./document-read";
import { persistExtraction } from "./document-store";
import { fileHolder } from "./duplicate-key";
import type { ExtractionRequest, ExtractionResult, LLMExtractorPort } from "./llm/extractor";
import type { Auth, Env } from "./session";
import { inspectUpload } from "./upload-intake";

const safeExtract = (extractor: LLMExtractorPort, request: ExtractionRequest) =>
  extractor
    .extract(request)
    .catch((): ExtractionResult => ({ ok: false, reason: "PROVIDER_ERROR" }));

// AC9.2: the multipart body is cut off before it is buffered; the envelope adds a little framing.
const uploadLimit = bodyLimit({
  maxSize: MAX_UPLOAD_BYTES + 64 * 1024,
  onError: (c) => c.json({ error: "FILE_TOO_LARGE" satisfies ApiErrorCode }, 413),
});

export function documentRoutes(
  db: Db,
  extractor: LLMExtractorPort,
  auth: Auth,
  files: Omit<FileDeps, "db">,
) {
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
        uploadLimit,
        zValidator("form", uploadFormSchema),
        async (c) => {
          const { departmentId, file } = c.req.valid("form");
          // AC9.2: size and magic bytes first; nothing below runs for a refused file.
          const intake = await inspectUpload(file);
          if (!intake.ok)
            return c.json({ error: intake.error satisfies ApiErrorCode }, intake.status);
          // AC9.3: a file held by a live document is refused before any AI work or write.
          const holder = await fileHolder(db, intake.file.sha256);
          if (holder) {
            return c.json(
              { error: "DUPLICATE_FILE" satisfies ApiErrorCode, documentId: holder },
              409,
            );
          }
          // Pre-check before any AI work; persistExtraction re-checks under lock (AC8.4).
          const department = await lockDepartment(db, departmentId);
          if (department === "UNKNOWN_DEPARTMENT") {
            return c.json({ error: department satisfies ApiErrorCode }, 422);
          }
          if (department === "DEPARTMENT_ARCHIVED") {
            return c.json({ error: department satisfies ApiErrorCode }, 409);
          }
          // Stored before the row that points at it is committed (content-addressed, idempotent).
          await files.blobs.put(intake.file.sha256, intake.bytes);
          // The extractor runs outside any transaction; only its validated outcome is persisted.
          const { mime } = intake.file;
          const request = { fileName: file.name, mimeType: mime, bytes: intake.bytes };
          const result = await safeExtract(extractor, request);
          const uploadedBy = c.get("user").id;
          const base = {
            departmentId,
            uploadedBy,
            fileName: file.name,
            source: "LLM" as const,
            file: intake.file,
          };
          const persisted = await persistExtraction(db, base, result);
          if (!persisted.ok) {
            const documentId = "documentId" in persisted ? persisted.documentId : undefined;
            return c.json({ error: persisted.error satisfies ApiErrorCode, documentId }, 409);
          }
          return c.json(await loadDetail(db, persisted.id), 201);
        },
      )
      // AC9.5: staff session or the approver's token; see document-file.ts for the matrix.
      // `?approval=` is read raw on purpose: present-but-empty must still select the token path.
      .get("/documents/:id/file", (c) => serveDocumentFile({ db, ...files }, c, c.req.param("id")))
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

import { zValidator } from "@hono/zod-validator";
import { asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  documentFieldsSchema,
  documentIdParamSchema,
  MAX_UPLOAD_BYTES,
  type UploadMime,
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
import { extractEinvoice } from "./einvoice/extract";
import { judgeEinvoiceSignature, persistEinvoice } from "./einvoice/persist";
import type { XmlRejectReason } from "./einvoice/safe-parse";
import type { TrustStore } from "./einvoice/signature/chain";
import type { ExtractionRequest, ExtractionResult, LLMExtractorPort } from "./llm/extractor";
import { log } from "./log";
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

const XML: UploadMime = "application/xml";

/** AC23C.7: the fixed reason name only; never the file name, the content or a raw XML value (R2). */
const logRejectedXml = (requestId: string, status: 413 | 415, reason: XmlRejectReason) =>
  log("warn", "einvoice.rejected", { requestId, status, reason });

/**
 * `companyTaxId` (ADR-0010 §6, AC15.10): the recipient every e-Fatura must name; unset in dev/test.
 * `trustStore` (ADR-0016 §9, §10): the roots an e-Fatura signature must chain to.
 */
export function documentRoutes(
  db: Db,
  extractor: LLMExtractorPort,
  auth: Auth,
  files: Omit<FileDeps, "db">,
  { companyTaxId, trustStore }: { companyTaxId?: string; trustStore: TrustStore },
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
          if (!intake.ok) {
            if (intake.status === 413 && intake.xmlReason)
              logRejectedXml(c.get("requestId"), intake.status, intake.xmlReason);
            return c.json({ error: intake.error satisfies ApiErrorCode }, intake.status);
          }
          // ADR-0010 §5: XML is parsed before any lookup, write or stored file; a reject is final.
          const xml = intake.file.mime === XML ? extractEinvoice(intake.bytes, companyTaxId) : null;
          if (xml?.kind === "REJECTED") {
            logRejectedXml(c.get("requestId"), xml.status, xml.reason);
            const error = xml.status === 413 ? "FILE_TOO_LARGE" : "UNSUPPORTED_FILE_TYPE";
            return c.json({ error: error satisfies ApiErrorCode }, xml.status);
          }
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
          const uploadedBy = c.get("user").id;
          // ADR-0013 §6: the bytes are written under the file lock, in the transaction that
          // inserts the row (document-store `liveFileHolder`), never before it.
          const storeFile = () => files.blobs.put(intake.file.sha256, intake.bytes);
          const base = {
            departmentId,
            uploadedBy,
            fileName: file.name,
            file: intake.file,
            storeFile,
          };
          let persisted: Awaited<ReturnType<typeof persistExtraction>>;
          if (xml) {
            // AC15.1: the e-Fatura path never calls the LLM adapter. ADR-0016 §1: received now.
            const verify = { store: trustStore, receivedAt: files.now() };
            const signature = judgeEinvoiceSignature(intake.bytes, xml, verify);
            const einvoiceBase = { ...base, source: "EINVOICE_XML" as const };
            persisted = await persistEinvoice(db, einvoiceBase, xml, signature);
          } else {
            // The extractor runs outside any transaction; only its validated outcome is persisted.
            const { mime } = intake.file;
            const request = { fileName: file.name, mimeType: mime, bytes: intake.bytes };
            const result = await safeExtract(extractor, request);
            persisted = await persistExtraction(db, { ...base, source: "LLM" }, result);
          }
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
          if (
            outcome === "INVALID_TRANSITION" ||
            outcome === "FIELDS_LOCKED" ||
            outcome === "DEPARTMENT_ARCHIVED"
          )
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

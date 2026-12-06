import { zValidator } from "@hono/zod-validator";
import { asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  type DocumentFields,
  documentFieldsSchema,
  documentIdParamSchema,
  extractionSchema,
  type QuarantineReason,
  uploadFormSchema,
} from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, departments, documentLines, documents } from "../db/schema";
import { canCorrect, canDiscard, diffFields, validateExtraction } from "../domain/document";
import type { ExtractionResult, LLMExtractorPort } from "./llm/extractor";
import type { Auth, Env } from "./session";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Querier = Db | Tx;
type DocumentRow = typeof documents.$inferSelect;
type LineRow = typeof documentLines.$inferSelect;
type LineInput = DocumentFields["lines"][number];

async function departmentExists(q: Querier, id: string): Promise<boolean> {
  const [row] = await q
    .select({ id: departments.id })
    .from(departments)
    .where(eq(departments.id, id));
  return row !== undefined;
}

/** Rebuilds the editable fields from stored rows; `null` when extraction never produced them. */
function toFields(doc: DocumentRow, lines: LineRow[]): DocumentFields | null {
  const { supplierTaxId, invoiceNo, invoiceDate, netMinor, vatMinor, grossMinor } = doc;
  if (
    supplierTaxId === null ||
    invoiceNo === null ||
    invoiceDate === null ||
    netMinor === null ||
    vatMinor === null ||
    grossMinor === null
  ) {
    return null;
  }
  return {
    departmentId: doc.departmentId,
    supplierTaxId,
    invoiceNo,
    invoiceDate,
    netMinor,
    vatMinor,
    grossMinor,
    lines: lines.map((l) => ({
      description: l.description,
      quantityMilli: l.quantityMilli,
      unitPriceMinor: l.unitPriceMinor,
      discountMinor: l.discountMinor,
      vatRate: l.vatRate,
      netMinor: l.netMinorRead,
      vatMinor: l.vatMinorRead,
    })),
  };
}

async function loadDetail(q: Querier, id: string) {
  const [doc] = await q.select().from(documents).where(eq(documents.id, id));
  if (!doc) return null;
  const lines = await q
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, id))
    .orderBy(asc(documentLines.position));
  const audit = await q
    .select({
      id: auditEvents.id,
      event: auditEvents.event,
      actorId: auditEvents.actorId,
      before: auditEvents.before,
      after: auditEvents.after,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .where(eq(auditEvents.documentId, id))
    .orderBy(asc(auditEvents.id));
  return {
    id: doc.id,
    fileName: doc.fileName,
    status: doc.status,
    quarantineReason: doc.quarantineReason,
    currency: doc.currency,
    manuallyCorrected: doc.manuallyCorrected,
    createdAt: doc.createdAt,
    fields: toFields(doc, lines),
    computedLines: lines.map((l) => ({ netMinor: l.netMinor, vatMinor: l.vatMinor })),
    audit,
  };
}

/** Replaces the document's lines with the read values plus the domain-computed values. */
async function writeLines(
  tx: Tx,
  documentId: string,
  lines: readonly LineInput[],
  computed: readonly { netMinor: number; vatMinor: number }[],
): Promise<void> {
  await tx.delete(documentLines).where(eq(documentLines.documentId, documentId));
  await tx.insert(documentLines).values(
    lines.map((l, position) => ({
      documentId,
      position,
      description: l.description,
      quantityMilli: l.quantityMilli,
      unitPriceMinor: l.unitPriceMinor,
      discountMinor: l.discountMinor,
      vatRate: l.vatRate,
      netMinorRead: l.netMinor,
      vatMinorRead: l.vatMinor,
      netMinor: computed[position]?.netMinor ?? 0,
      vatMinor: computed[position]?.vatMinor ?? 0,
    })),
  );
}

function statusEvent(
  documentId: string,
  actorId: string | null,
  before: { status: string; quarantineReason: QuarantineReason | null },
  reason: QuarantineReason | null,
) {
  return {
    documentId,
    actorId,
    event: reason ? ("QUARANTINED" as const) : ("EXTRACTED" as const),
    before,
    after: { status: reason ? "QUARANTINED" : "EXTRACTED", quarantineReason: reason },
  };
}

type NewDocument = { departmentId: string; uploadedBy: string; fileName: string };
const UPLOADED = { status: "UPLOADED", quarantineReason: null };

async function insertDocument(tx: Tx, values: typeof documents.$inferInsert): Promise<string> {
  const [row] = await tx.insert(documents).values(values).returning({ id: documents.id });
  if (!row) throw new Error("document insert returned no row");
  return row.id;
}

/** State table row 1: header and lines stay NULL. */
function insertParseFailed(db: Db, base: NewDocument, cause: string): Promise<string> {
  return db.transaction(async (tx) => {
    const id = await insertDocument(tx, {
      ...base,
      status: "QUARANTINED",
      quarantineReason: "PARSE_FAILED",
    });
    const event = statusEvent(id, null, UPLOADED, "PARSE_FAILED");
    await tx.insert(auditEvents).values({ ...event, after: { ...event.after, cause } });
    return id;
  });
}

/**
 * SYSTEM step: untrusted extractor output → Zod → domain gate → EXTRACTED | QUARANTINED.
 * The document and its outcome are written in one transaction, so UPLOADED is never committed.
 */
async function persistExtraction(
  db: Db,
  base: NewDocument,
  result: ExtractionResult,
): Promise<string> {
  const parsed = result.ok ? extractionSchema.safeParse(result.raw) : null;
  if (!parsed?.success) {
    return insertParseFailed(db, base, result.ok ? "SCHEMA_INVALID" : result.reason);
  }
  const data = parsed.data;
  const { reason, lines } = validateExtraction(data);
  try {
    return await db.transaction(async (tx) => {
      const id = await insertDocument(tx, {
        ...base,
        status: reason ? "QUARANTINED" : "EXTRACTED",
        quarantineReason: reason,
        supplierTaxId: data.supplierTaxId,
        invoiceNo: data.invoiceNo,
        invoiceDate: data.invoiceDate,
        currency: data.currency,
        netMinor: data.netMinor,
        vatMinor: data.vatMinor,
        grossMinor: data.grossMinor,
      });
      await writeLines(tx, id, data.lines, lines);
      await tx.insert(auditEvents).values(statusEvent(id, null, UPLOADED, reason));
      return id;
    });
  } catch (err) {
    // Schema-valid output that the database still rejects is unparseable (Q3, ADR-0002 §7).
    console.error("extraction persist rejected; quarantining as PARSE_FAILED", err);
    return insertParseFailed(db, base, "PERSIST_REJECTED");
  }
}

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

  return new Hono<Env>()
    .get("/departments", requireSession, async (c) => {
      const rows = await db
        .select({ id: departments.id, name: departments.name })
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
      if (!detail) return c.json({ error: "NOT_FOUND" }, 404);
      return c.json(detail, 200);
    })
    .post(
      "/documents",
      requireSession,
      operatorOnly,
      zValidator("form", uploadFormSchema),
      async (c) => {
        const { departmentId, file } = c.req.valid("form");
        if (!(await departmentExists(db, departmentId))) {
          return c.json({ error: "UNKNOWN_DEPARTMENT" }, 422);
        }
        // The extractor runs outside any transaction; only its validated outcome is persisted.
        const result = await safeExtract(extractor, file);
        const base = { departmentId, uploadedBy: c.get("user").id, fileName: file.name };
        const id = await persistExtraction(db, base, result);
        return c.json(await loadDetail(db, id), 201);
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
        const outcome = await db.transaction(async (tx) => {
          const [doc] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
          if (!doc) return "NOT_FOUND" as const;
          if (!canCorrect(doc)) return "INVALID_TRANSITION" as const;
          if (!(await departmentExists(tx, input.departmentId)))
            return "UNKNOWN_DEPARTMENT" as const;

          const lines = await tx
            .select()
            .from(documentLines)
            .where(eq(documentLines.documentId, id))
            .orderBy(asc(documentLines.position));
          const changes = diffFields(toFields(doc, lines), input);
          if (changes.length > 0) {
            await tx.insert(auditEvents).values(
              changes.map((ch) => ({
                documentId: id,
                actorId,
                event: "FIELD_CORRECTED" as const,
                before: { field: ch.field, value: ch.before },
                after: { field: ch.field, value: ch.after },
              })),
            );
          }
          // Correctable documents always passed the currency check, so their stored currency is TRY.
          const { reason, lines: computed } = validateExtraction({
            ...input,
            currency: doc.currency ?? "",
          });
          await tx
            .update(documents)
            .set({
              status: reason ? "QUARANTINED" : "EXTRACTED",
              quarantineReason: reason,
              departmentId: input.departmentId,
              supplierTaxId: input.supplierTaxId,
              invoiceNo: input.invoiceNo,
              invoiceDate: input.invoiceDate,
              netMinor: input.netMinor,
              vatMinor: input.vatMinor,
              grossMinor: input.grossMinor,
              manuallyCorrected: reason ? doc.manuallyCorrected : true,
            })
            .where(eq(documents.id, id));
          await writeLines(tx, id, input.lines, computed);
          const before = { status: doc.status, quarantineReason: doc.quarantineReason };
          await tx.insert(auditEvents).values(statusEvent(id, actorId, before, reason));
          return "OK" as const;
        });
        if (outcome === "NOT_FOUND") return c.json({ error: outcome }, 404);
        if (outcome === "INVALID_TRANSITION") return c.json({ error: outcome }, 409);
        if (outcome === "UNKNOWN_DEPARTMENT") return c.json({ error: outcome }, 422);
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
      if (outcome === "NOT_FOUND") return c.json({ error: outcome }, 404);
      if (outcome === "INVALID_TRANSITION") return c.json({ error: outcome }, 409);
      return c.json(await loadDetail(db, id), 200);
    });
}

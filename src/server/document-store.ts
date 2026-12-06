import { and, asc, eq, inArray, ne } from "drizzle-orm";
import {
  type DocumentFields,
  extractionSchema,
  LIVE_STATUSES,
  normalizeInvoiceNo,
  type QuarantineReason,
} from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, departments, documentLines, documents } from "../db/schema";
import { applyDuplicateGate, canCorrect, diffFields, validateExtraction } from "../domain/document";
import type { ExtractionResult } from "./llm/extractor";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Querier = Db | Tx;
type DocumentRow = typeof documents.$inferSelect;
type LineRow = typeof documentLines.$inferSelect;
type LineInput = DocumentFields["lines"][number];

const DUPLICATE_KEY_INDEX = "documents_duplicate_key_idx";

export async function departmentExists(q: Querier, id: string): Promise<boolean> {
  const [row] = await q
    .select({ id: departments.id })
    .from(departments)
    .where(eq(departments.id, id));
  return row !== undefined;
}

/** D2: is the key held by another live document? `excludeId` skips the document being revalidated. */
async function keyTaken(
  q: Querier,
  supplierTaxId: string,
  invoiceNoNormalized: string,
  excludeId?: string,
): Promise<boolean> {
  const [row] = await q
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.supplierTaxId, supplierTaxId),
        eq(documents.invoiceNoNormalized, invoiceNoNormalized),
        inArray(documents.status, LIVE_STATUSES),
        excludeId ? ne(documents.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  return row !== undefined;
}

function isDuplicateKeyViolation(err: unknown): boolean {
  for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: unknown; constraint_name?: unknown };
    if (pg.code === "23505" && pg.constraint_name === DUPLICATE_KEY_INDEX) return true;
  }
  return false;
}

/**
 * The pre-check misses keys held by still-uncommitted transactions; the partial unique index is the
 * real guarantee (AC2.5). A loser of that race reruns its whole transaction as DUPLICATE_CONFLICT.
 */
async function withDuplicateFallback<T>(attempt: (forceDuplicate: boolean) => Promise<T>) {
  try {
    return await attempt(false);
  } catch (err) {
    if (!isDuplicateKeyViolation(err)) throw err;
    return attempt(true);
  }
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

const linesOf = (q: Querier, id: string) =>
  q
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, id))
    .orderBy(asc(documentLines.position));

export async function loadDetail(q: Querier, id: string) {
  const [doc] = await q.select().from(documents).where(eq(documents.id, id));
  if (!doc) return null;
  const lines = await linesOf(q, id);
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
 * SYSTEM step: untrusted extractor output → Zod → domain gate → duplicate gate → EXTRACTED | QUARANTINED.
 * The document and its outcome are written in one transaction, so UPLOADED is never committed.
 */
export async function persistExtraction(
  db: Db,
  base: NewDocument,
  result: ExtractionResult,
): Promise<string> {
  const parsed = result.ok ? extractionSchema.safeParse(result.raw) : null;
  if (!parsed?.success) {
    return insertParseFailed(db, base, result.ok ? "SCHEMA_INVALID" : result.reason);
  }
  const data = parsed.data;
  const { reason: contentReason, lines } = validateExtraction(data);
  const invoiceNoNormalized = normalizeInvoiceNo(data.invoiceNo);
  try {
    return await withDuplicateFallback((forceDuplicate) =>
      db.transaction(async (tx) => {
        const taken =
          forceDuplicate ||
          (contentReason === null && (await keyTaken(tx, data.supplierTaxId, invoiceNoNormalized)));
        const reason = applyDuplicateGate(contentReason, taken);
        const id = await insertDocument(tx, {
          ...base,
          status: reason ? "QUARANTINED" : "EXTRACTED",
          quarantineReason: reason,
          supplierTaxId: data.supplierTaxId,
          invoiceNo: data.invoiceNo,
          invoiceNoNormalized,
          invoiceDate: data.invoiceDate,
          currency: data.currency,
          netMinor: data.netMinor,
          vatMinor: data.vatMinor,
          grossMinor: data.grossMinor,
        });
        await writeLines(tx, id, data.lines, lines);
        await tx.insert(auditEvents).values(statusEvent(id, null, UPLOADED, reason));
        return id;
      }),
    );
  } catch (err) {
    // Schema-valid output that the database still rejects is unparseable (Q3, ADR-0002 §7).
    console.error("extraction persist rejected; quarantining as PARSE_FAILED", err);
    return insertParseFailed(db, base, "PERSIST_REJECTED");
  }
}

async function hasFieldCorrections(tx: Tx, documentId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(and(eq(auditEvents.documentId, documentId), eq(auditEvents.event, "FIELD_CORRECTED")))
    .limit(1);
  return row !== undefined;
}

type CorrectOutcome = "OK" | "NOT_FOUND" | "INVALID_TRANSITION" | "UNKNOWN_DEPARTMENT";

/** State table rows 6–7: field-level audit, then the full gate runs again (Q1, D3). */
export function correctDocument(
  db: Db,
  id: string,
  input: DocumentFields,
  actorId: string,
): Promise<CorrectOutcome> {
  return withDuplicateFallback((forceDuplicate) =>
    db.transaction(async (tx): Promise<CorrectOutcome> => {
      const [doc] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
      if (!doc) return "NOT_FOUND";
      if (!canCorrect(doc)) return "INVALID_TRANSITION";
      if (!(await departmentExists(tx, input.departmentId))) return "UNKNOWN_DEPARTMENT";

      const changes = diffFields(toFields(doc, await linesOf(tx, id)), input);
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
      const { reason: contentReason, lines: computed } = validateExtraction({
        ...input,
        currency: doc.currency ?? "",
      });
      const invoiceNoNormalized = normalizeInvoiceNo(input.invoiceNo);
      const taken =
        forceDuplicate ||
        (contentReason === null &&
          (await keyTaken(tx, input.supplierTaxId, invoiceNoNormalized, id)));
      const reason = applyDuplicateGate(contentReason, taken);
      // Q2: the manual flag reflects real field corrections, not a mere revalidation.
      const corrected = changes.length > 0 || (await hasFieldCorrections(tx, id));
      await tx
        .update(documents)
        .set({
          status: reason ? "QUARANTINED" : "EXTRACTED",
          quarantineReason: reason,
          departmentId: input.departmentId,
          supplierTaxId: input.supplierTaxId,
          invoiceNo: input.invoiceNo,
          invoiceNoNormalized,
          invoiceDate: input.invoiceDate,
          netMinor: input.netMinor,
          vatMinor: input.vatMinor,
          grossMinor: input.grossMinor,
          manuallyCorrected: doc.manuallyCorrected || (reason === null && corrected),
        })
        .where(eq(documents.id, id));
      await writeLines(tx, id, input.lines, computed);
      const before = { status: doc.status, quarantineReason: doc.quarantineReason };
      await tx.insert(auditEvents).values(statusEvent(id, actorId, before, reason));
      return "OK";
    }),
  );
}

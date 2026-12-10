import { eq, sql } from "drizzle-orm";
import {
  type DocumentFields,
  type DocumentSource,
  extractionSchema,
  normalizeInvoiceNo,
  type QuarantineReason,
  type UploadMime,
} from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documentLines, documents } from "../db/schema";
import { applyDuplicateGate, validateExtraction } from "../domain/document";
import { lockDepartment } from "./department-guard";
import {
  FILE_SHA_INDEX,
  fileHolder,
  isUniqueViolation,
  keyTaken,
  withDuplicateFallback,
} from "./duplicate-key";
import type { ExtractionResult } from "./llm/extractor";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type LineInput = DocumentFields["lines"][number];

/** Replaces the document's lines with the read values plus the domain-computed values. */
export async function writeLines(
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
      withholdingTenths: l.withholdingTenths,
      netMinorRead: l.netMinor,
      vatMinorRead: l.vatMinor,
      netMinor: computed[position]?.netMinor ?? 0,
      vatMinor: computed[position]?.vatMinor ?? 0,
    })),
  );
}

/** Header amounts as read (M4: `netMinor` stays the only budget amount). */
export const headerOf = (f: Omit<DocumentFields, "departmentId">) => ({
  documentDiscountMinor: f.documentDiscountMinor,
  netMinor: f.netMinor,
  vatMinor: f.vatMinor,
  grossMinor: f.grossMinor,
  withheldVatMinor: f.withheldVatMinor,
  payableMinor: f.payableMinor,
});

export function statusEvent(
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

/** Slice 9: the stored upload; absent only for documents written without a file (demo seed). */
export type StoredFile = {
  sha256: string;
  mime: UploadMime;
  sizeBytes: number;
  storageKey: string;
};
type NewDocument = {
  departmentId: string;
  uploadedBy: string;
  fileName: string;
  /** ADR-0010 §12: required, the column has no default. */
  source: DocumentSource;
  file?: StoredFile;
};
const UPLOADED = { status: "UPLOADED", quarantineReason: null };

async function insertDocument(
  tx: Tx,
  { file, ...base }: NewDocument,
  values: Omit<typeof documents.$inferInsert, keyof NewDocument>,
): Promise<string> {
  const [row] = await tx
    .insert(documents)
    .values({
      ...base,
      ...values,
      fileSha256: file?.sha256 ?? null,
      fileMime: file?.mime ?? null,
      fileSizeBytes: file?.sizeBytes ?? null,
      fileStorageKey: file?.storageKey ?? null,
    })
    .returning({ id: documents.id });
  if (!row) throw new Error("document insert returned no row");
  return row.id;
}

type Persisted =
  | { ok: true; id: string }
  | { ok: false; error: "DEPARTMENT_ARCHIVED" }
  | { ok: false; error: "DUPLICATE_FILE"; documentId: string };
const ARCHIVED = { ok: false, error: "DEPARTMENT_ARCHIVED" } as const;
const duplicateFile = (documentId: string) =>
  ({ ok: false, error: "DUPLICATE_FILE", documentId }) as const;

/**
 * AC9.3 race: persists of the same file are serialized on a namespaced advisory lock, and the live
 * holder is re-read under it. A loser of two identical concurrent uploads waits for the winner's
 * commit and then sees it, so the answer is a deterministic 409, never a 500 or a second row.
 */
async function liveFileHolder(tx: Tx, file: StoredFile | undefined): Promise<string | null> {
  if (!file) return null;
  const lockKey = `doc_sha:${file.sha256}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
  return fileHolder(tx, file.sha256);
}

/** AC8.4: the authoritative department check, in the transaction that inserts the document. */
const departmentOpen = async (tx: Tx, departmentId: string) =>
  (await lockDepartment(tx, departmentId)) === "OK";

/** State table row 1: header and lines stay NULL. */
function insertParseFailed(db: Db, base: NewDocument, cause: string): Promise<Persisted> {
  return db.transaction(async (tx): Promise<Persisted> => {
    if (!(await departmentOpen(tx, base.departmentId))) return ARCHIVED;
    const holder = await liveFileHolder(tx, base.file);
    if (holder) return duplicateFile(holder);
    const id = await insertDocument(tx, base, {
      status: "QUARANTINED",
      quarantineReason: "PARSE_FAILED",
    });
    const event = statusEvent(id, null, UPLOADED, "PARSE_FAILED");
    await tx.insert(auditEvents).values({ ...event, after: { ...event.after, cause } });
    return { ok: true, id };
  });
}

/**
 * SYSTEM step: untrusted extractor output → Zod → domain gate → duplicate gate → EXTRACTED | QUARANTINED.
 * The document and its outcome are written in one transaction, so UPLOADED is never committed.
 * A department archived while the extractor ran refuses the insert (AC8.4).
 */
export async function persistExtraction(
  db: Db,
  base: NewDocument,
  result: ExtractionResult,
): Promise<Persisted> {
  const parsed = result.ok ? extractionSchema.safeParse(result.raw) : null;
  if (!parsed?.success) {
    return insertParseFailed(db, base, result.ok ? "SCHEMA_INVALID" : result.reason);
  }
  const data = parsed.data;
  const { reason: contentReason, lines } = validateExtraction(data);
  const invoiceNoNormalized = normalizeInvoiceNo(data.invoiceNo);
  try {
    return await withDuplicateFallback((forceDuplicate) =>
      db.transaction(async (tx): Promise<Persisted> => {
        if (!(await departmentOpen(tx, base.departmentId))) return ARCHIVED;
        const holder = await liveFileHolder(tx, base.file);
        if (holder) return duplicateFile(holder);
        const taken =
          forceDuplicate ||
          (contentReason === null && (await keyTaken(tx, data.supplierTaxId, invoiceNoNormalized)));
        const reason = applyDuplicateGate(contentReason, taken);
        const id = await insertDocument(tx, base, {
          status: reason ? "QUARANTINED" : "EXTRACTED",
          quarantineReason: reason,
          supplierTaxId: data.supplierTaxId,
          invoiceNo: data.invoiceNo,
          invoiceNoNormalized,
          invoiceDate: data.invoiceDate,
          currency: data.currency,
          ...headerOf(data),
        });
        await writeLines(tx, id, data.lines, lines);
        await tx.insert(auditEvents).values(statusEvent(id, null, UPLOADED, reason));
        return { ok: true, id };
      }),
    );
  } catch (err) {
    // Defence in depth: the file index is the real guarantee behind the lock (AC9.3).
    if (base.file && isUniqueViolation(err, [FILE_SHA_INDEX])) {
      const holder = await fileHolder(db, base.file.sha256);
      if (holder) return duplicateFile(holder);
    }
    // Schema-valid output that the database still rejects is unparseable (Q3, ADR-0002 §7).
    console.error("extraction persist rejected; quarantining as PARSE_FAILED", err);
    return insertParseFailed(db, base, "PERSIST_REJECTED");
  }
}

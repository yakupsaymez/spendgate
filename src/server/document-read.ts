import { asc, eq } from "drizzle-orm";
import type { DocumentFields, UploadMime } from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documentLines, documents } from "../db/schema";
import type { Tx } from "./document-store";
import { signatureOf } from "./signature-view";

type Querier = Db | Tx;
type DocumentRow = typeof documents.$inferSelect;
type LineRow = typeof documentLines.$inferSelect;

/** Slice 9: what the UI may know about the stored file; `null` for documents from before storage. */
export function fileOf(doc: DocumentRow) {
  const { fileSha256, fileMime, fileSizeBytes } = doc;
  if (fileSha256 === null || fileMime === null || fileSizeBytes === null) return null;
  // ADR-0013 §7: a marked file is never previewed again (GET …/file answers 410 FILE_PURGED).
  const purged = doc.filePurgedAt !== null;
  return { mime: fileMime as UploadMime, sizeBytes: fileSizeBytes, sha256: fileSha256, purged };
}

/** Rebuilds the editable fields from stored rows; `null` when extraction never produced them. */
export function toFields(doc: DocumentRow, lines: LineRow[]): DocumentFields | null {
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
    ...amountsOf(doc, grossMinor),
    netMinor,
    vatMinor,
    grossMinor,
    lines: lines.map(lineFieldsOf),
  };
}

/** AC10.1/AC10.2 header amounts; rows from before Slice 10 were backfilled (drizzle/0012). */
export function amountsOf(doc: DocumentRow, grossMinor: number) {
  return {
    documentDiscountMinor: doc.documentDiscountMinor ?? 0,
    withheldVatMinor: doc.withheldVatMinor ?? 0,
    payableMinor: doc.payableMinor ?? grossMinor,
  };
}

/** A stored line as read by the extractor (the domain recomputes the rest). */
export function lineFieldsOf(l: LineRow) {
  return {
    description: l.description,
    quantityMilli: l.quantityMilli,
    unitPriceMinor: l.unitPriceMinor,
    discountMinor: l.discountMinor,
    vatRate: l.vatRate,
    withholdingTenths: l.withholdingTenths,
    netMinor: l.netMinorRead,
    vatMinor: l.vatMinorRead,
  };
}

export const linesOf = (q: Querier, id: string) =>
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
    // ADR-0010 §12: how the fields were read; the e-Fatura header (NULL on the LLM path).
    source: doc.source,
    supplierName: doc.supplierName,
    einvoiceProfile: doc.einvoiceProfile,
    einvoiceType: doc.einvoiceType,
    ettn: doc.ettn, // AC16.1, AC16.3 (E6): shown in the e-Fatura preview
    signature: signatureOf(doc, audit), // ADR-0016 §4, §8: null for NOT_CHECKED
    file: fileOf(doc),
    fields: toFields(doc, lines),
    computedLines: lines.map((l) => ({ netMinor: l.netMinor, vatMinor: l.vatMinor })),
    audit,
  };
}

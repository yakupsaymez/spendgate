import { eq } from "drizzle-orm";
import {
  type DocumentFields,
  type DocumentSource,
  normalizeInvoiceNo,
  type QuarantineReason,
  type UploadMime,
} from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documentLines, documents } from "../db/schema";
import { applyDuplicateGate } from "../domain/document";
import type { UnsupportedCause } from "../domain/einvoice-gate";
import { pickQuarantineReason } from "../domain/einvoice-signature";
import { lockDepartment } from "./department-guard";
import {
  type DuplicateKey,
  FILE_SHA_INDEX,
  fileHolder,
  isUniqueViolation,
  KEY_INDEXES,
  takenKey,
  withDuplicateFallback,
} from "./duplicate-key";
import { gateExtraction } from "./extraction-gate";
import { lockStoredFile } from "./file-lock";
import type { ExtractionResult } from "./llm/extractor";
import { log } from "./log";
import { describeError } from "./log-safe";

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
  duplicateKey: DuplicateKey | null = null,
) {
  // E9 (Slice 16): a DUPLICATE_CONFLICT names the key it collided on.
  const key = reason === "DUPLICATE_CONFLICT" && duplicateKey ? { duplicateKey } : {};
  return {
    documentId,
    actorId,
    event: reason ? ("QUARANTINED" as const) : ("EXTRACTED" as const),
    before,
    after: { status: reason ? "QUARANTINED" : "EXTRACTED", quarantineReason: reason, ...key },
  };
}

/** Slice 9: the stored upload; absent only for documents written without a file (demo seed). */
export type StoredFile = {
  sha256: string;
  mime: UploadMime;
  sizeBytes: number;
  storageKey: string;
};
/** ADR-0010 §12: e-Fatura header columns; absent on the LLM path and on PARSE_FAILED. */
type EinvoiceColumns = {
  einvoiceProfile: string;
  einvoiceType: string;
  supplierName: string | null;
  /** AC16.1: canonical ETTN, the second duplicate key of an e-Fatura. */
  ettn: string;
};
export type NewDocument = {
  departmentId: string;
  uploadedBy: string;
  fileName: string;
  /** ADR-0010 §12: required, the column has no default. */
  source: DocumentSource;
  file?: StoredFile;
  /**
   * ADR-0013 §6: writes the upload's bytes to the store. Called under the file lock, after the
   * live-holder check, in the transaction that inserts the row, so cleanup never sees the file
   * unreferenced between the write and the COMMIT.
   */
  storeFile?: () => Promise<unknown>;
  einvoice?: EinvoiceColumns;
  /** ADR-0016 §4, §7: on every XML row, PARSE_FAILED included; kept when `einvoice` is dropped. */
  signature?: SignatureColumns;
};
type SignatureColumns = Pick<
  typeof documents.$inferInsert,
  "signatureStatus" | "signerName" | "signerId" | "signerCertSerial" | "signatureTrust"
>;
/** ADR-0010 §10, §11: what the XML gate found; written to the outcome's audit `after`. */
export type XmlVerdict = {
  causes: readonly UnsupportedCause[];
  zeroCharges: number;
  /** P2-4: lines whose VAT came from the document's single rate. */
  lineTaxMissing: readonly number[];
  /** ADR-0016 §4: the signature's reason (by priority) and its audit `after.signature`. */
  signature?: { reason: "SIGNATURE_INVALID" | null; audit: Record<string, unknown> };
};
const UPLOADED = { status: "UPLOADED", quarantineReason: null };

const xmlAfter = (xml: XmlVerdict | undefined) => ({
  ...(xml?.signature ? { signature: xml.signature.audit } : {}),
  ...(xml && xml.causes.length > 0 ? { causes: xml.causes } : {}),
  ...(xml && xml.zeroCharges > 0 ? { zeroCharges: xml.zeroCharges } : {}),
  ...(xml && xml.lineTaxMissing.length > 0 ? { lineTaxMissing: xml.lineTaxMissing } : {}),
});

async function insertDocument(
  tx: Tx,
  { file, einvoice, signature, storeFile: _, ...base }: NewDocument,
  values: Omit<typeof documents.$inferInsert, keyof NewDocument>,
): Promise<string> {
  const [row] = await tx
    .insert(documents)
    .values({
      ...base,
      ...einvoice,
      ...signature,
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
 * ADR-0013 §6: with no live holder the file is written here, under the same lock the cleanup job
 * takes, and the lock is held until this transaction's row commits.
 */
async function liveFileHolder(tx: Tx, base: NewDocument): Promise<string | null> {
  if (!base.file) return null;
  await lockStoredFile(tx, base.file.sha256);
  const holder = await fileHolder(tx, base.file.sha256);
  if (holder === null) await base.storeFile?.();
  return holder;
}

/** AC8.4: the authoritative department check, in the transaction that inserts the document. */
const departmentOpen = async (tx: Tx, departmentId: string) =>
  (await lockDepartment(tx, departmentId)) === "OK";

/**
 * State table row 1: header and lines stay NULL. Also the XML outcome whose values cannot be
 * represented without rounding (ADR-0010 §9): UNSUPPORTED_CONTENT with its causes, no fields.
 */
function insertWithoutFields(
  db: Db,
  base: NewDocument,
  reason: "PARSE_FAILED" | "SIGNATURE_INVALID" | "UNSUPPORTED_CONTENT",
  detail: Record<string, unknown>,
): Promise<Persisted> {
  return db.transaction(async (tx): Promise<Persisted> => {
    if (!(await departmentOpen(tx, base.departmentId))) return ARCHIVED;
    const holder = await liveFileHolder(tx, base);
    if (holder) return duplicateFile(holder);
    const id = await insertDocument(tx, base, { status: "QUARANTINED", quarantineReason: reason });
    const event = statusEvent(id, null, UPLOADED, reason);
    await tx.insert(auditEvents).values({ ...event, after: { ...event.after, ...detail } });
    return { ok: true, id };
  });
}

const insertParseFailed = (
  db: Db,
  base: NewDocument,
  detail: { cause: string; [k: string]: unknown },
) => insertWithoutFields(db, { ...base, einvoice: undefined }, "PARSE_FAILED", detail);

/** ADR-0010 §5: an e-Fatura that is a UBL Invoice but cannot be mapped (201, never a 500). */
export const persistXmlParseFailed = (
  db: Db,
  base: NewDocument,
  failure: { cause: string; field: string; head?: string; length?: number },
  signatureAudit: Record<string, unknown>,
) => insertParseFailed(db, base, { ...failure, signature: signatureAudit });

/**
 * ADR-0010 §9, §11: causes found but the extraction was withheld (excess precision).
 * ADR-0016 §4: SIGNATURE_INVALID outranks UNSUPPORTED_CONTENT; the causes are audited either way.
 */
export const persistXmlUnsupported = (db: Db, base: NewDocument, xml: XmlVerdict) =>
  insertWithoutFields(db, base, xml.signature?.reason ?? "UNSUPPORTED_CONTENT", xmlAfter(xml));

/**
 * SYSTEM step: untrusted extractor output → Zod → domain gate → duplicate gate → EXTRACTED | QUARANTINED.
 * The document and its outcome are written in one transaction, so UPLOADED is never committed.
 * A department archived while the extractor ran refuses the insert (AC8.4).
 */
export async function persistExtraction(
  db: Db,
  base: NewDocument,
  result: ExtractionResult,
  xml?: XmlVerdict,
): Promise<Persisted> {
  // ADR-0010 §11: an XML cause is UNSUPPORTED_CONTENT, ahead of the arithmetic gate.
  const gate = gateExtraction(result, xml?.causes.length ?? 0);
  if (gate.kind === "PARSE_FAILED") return insertParseFailed(db, base, { cause: gate.cause });
  const { data, contentReason, lines } = gate;
  const invoiceNoNormalized = normalizeInvoiceNo(data.invoiceNo);
  try {
    return await withDuplicateFallback(
      (forced) =>
        db.transaction(async (tx): Promise<Persisted> => {
          if (!(await departmentOpen(tx, base.departmentId))) return ARCHIVED;
          const holder = await liveFileHolder(tx, base);
          if (holder) return duplicateFile(holder);
          const keys = {
            supplierTaxId: data.supplierTaxId,
            invoiceNoNormalized,
            ettn: base.einvoice?.ettn,
          };
          // ADR-0016 §4: a quarantined signature outranks the content and duplicate gates.
          const signed = xml?.signature?.reason ?? null;
          const open = contentReason === null && signed === null;
          const taken = forced ?? (open ? await takenKey(tx, keys) : null);
          const reason = pickQuarantineReason([
            signed,
            applyDuplicateGate(contentReason, taken !== null),
          ]);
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
          const event = statusEvent(id, null, UPLOADED, reason, taken);
          const after = { ...event.after, ...xmlAfter(xml) };
          await tx.insert(auditEvents).values({ ...event, after });
          return { ok: true, id };
        }),
      KEY_INDEXES,
    );
  } catch (err) {
    // Defence in depth: the file index is the real guarantee behind the lock (AC9.3).
    if (base.file && isUniqueViolation(err, [FILE_SHA_INDEX])) {
      const holder = await fileHolder(db, base.file.sha256);
      if (holder) return duplicateFile(holder);
    }
    // Schema-valid output that the database still rejects is unparseable (Q3, ADR-0002 §7).
    // AC20.2: a constraint error's `detail` quotes the failing row (tax id included).
    log("error", "extraction persist rejected; quarantining as PARSE_FAILED", {
      err: describeError(err),
    });
    return insertParseFailed(db, base, { cause: "PERSIST_REJECTED" });
  }
}

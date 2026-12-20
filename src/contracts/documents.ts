import { z } from "zod";

export const DOCUMENT_STATUSES = [
  "UPLOADED",
  "EXTRACTED",
  "QUARANTINED",
  "RESERVED",
  "POSTED",
  "REJECTED",
  "EXPIRED",
  "REVERSED",
  "DISCARDED",
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** D2: statuses that hold the duplicate key. */
export const LIVE_STATUSES = ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"] as const;

// Listed in priority order: the first matching reason wins.
export const QUARANTINE_REASONS = [
  "PARSE_FAILED",
  "SIGNATURE_INVALID",
  "UNSUPPORTED_CONTENT",
  "ARITHMETIC_MISMATCH",
  "DUPLICATE_CONFLICT",
] as const;
export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];

/** ADR-0016 §4: NOT_CHECKED for every non-XML row and for XML taken before Slice 23 (AC23.9). */
export const SIGNATURE_STATUSES = [
  "NOT_CHECKED",
  "VALID",
  "INVALID",
  "UNTRUSTED",
  "MISSING",
] as const;
/** ADR-0016 §9: TEST only for a chain to the repository test root. */
export const SIGNATURE_TRUSTS = ["PRODUCTION", "TEST"] as const;
export type SignatureTrust = (typeof SIGNATURE_TRUSTS)[number];

export const AUDIT_EVENTS = [
  "EXTRACTED",
  "QUARANTINED",
  "FIELD_CORRECTED",
  "DISCARDED",
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "REVERSED",
  /** ADR-0011 §5: an operator renewed one recipient's approval link. */
  "APPROVAL_RESENT",
  /** ADR-0013 §5: the retention job marked the document's file as expected missing (SYSTEM). */
  "FILE_PURGE_MARKED",
] as const;

export const SUPPORTED_VAT_RATES: readonly number[] = [0, 1, 10, 20];
/** AC10.1: GİB VAT withholding ratios in tenths (0 = none); others are UNSUPPORTED_CONTENT. */
export const SUPPORTED_WITHHOLDING_TENTHS: readonly number[] = [0, 2, 3, 4, 5, 7, 9, 10];

// Bounds keep quantity_milli × unit_price_minor / 1000 within Number.MAX_SAFE_INTEGER.
// Out-of-range LLM output fails the schema and lands in PARSE_FAILED.
const minor = z.int().nonnegative();
const unitPriceMinor = z.int().nonnegative().max(1_000_000_000);
const quantityMilli = z.int().positive().max(1_000_000_000);
const taxId = z.string().regex(/^\d{10,11}$/, "VKN (10) or TCKN (11) digits");
// PostgreSQL rejects NUL bytes in text and years outside its date range; such schema-valid
// output must fail here (PARSE_FAILED) instead of at INSERT time.
const noNul = (s: string) => !s.includes("\u0000");
const text = (max: number) => z.string().max(max).refine(noNul, "NUL byte");
/**
 * D1: duplicate-key form of an invoice number — no whitespace or hyphens, locale-independent upper
 * case. #9: byte-identical to its SQL twin in drizzle/0008, which spells out the code points of JS
 * `\s` and wraps regexp_replace/upper in COLLATE "C". Turkish ı/İ fold to ASCII and only ASCII
 * a–z is upper-cased, so the key never depends on a database or runtime locale.
 */
export function normalizeInvoiceNo(invoiceNo: string): string {
  return invoiceNo
    .replace(/[\s-]+/g, "")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/[a-z]/g, (c) => c.toUpperCase());
}

const invoiceNo = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(noNul, "NUL byte")
  .refine((s) => normalizeInvoiceNo(s) !== "", "invoice number has no key characters");
const invoiceDate = z.iso
  .date()
  .refine((d) => d >= "1900-01-01" && d <= "2100-12-31", "year out of range");

const baseLine = {
  description: text(500),
  quantityMilli,
  unitPriceMinor,
  discountMinor: minor,
  /** Line net and VAT as read by the extractor (untrusted), as printed: before any document discount. */
  netMinor: minor,
  vatMinor: minor,
};

/**
 * Header amounts as printed. AC10.1/AC10.2: net is after the document discount, and
 * `payableMinor = grossMinor − withheldVatMinor` (equal to gross without withholding).
 */
const headerAmounts = {
  documentDiscountMinor: minor,
  netMinor: minor,
  vatMinor: minor,
  grossMinor: minor,
  withheldVatMinor: minor,
  payableMinor: minor,
};

/** Raw LLM output. Deliberately permissive about content so unsupported invoices are recognised, not rejected. */
export const extractionSchema = z.object({
  supplierTaxId: taxId,
  invoiceNo,
  invoiceDate,
  currency: text(8).trim().toUpperCase().min(1),
  ...headerAmounts,
  lines: z
    .array(
      z.object({
        ...baseLine,
        vatRate: z.int().nonnegative().max(100),
        withholdingTenths: z.int().nonnegative().max(10),
      }),
    )
    .min(1)
    .max(500),
});
export type Extraction = z.infer<typeof extractionSchema>;

/** Editable fields of a quarantined document; also the OPERATOR correction payload. */
export const documentFieldsSchema = z.object({
  departmentId: z.uuid(),
  supplierTaxId: taxId,
  invoiceNo,
  invoiceDate,
  ...headerAmounts,
  lines: z
    .array(
      z.object({
        ...baseLine,
        vatRate: z.int().refine((r) => SUPPORTED_VAT_RATES.includes(r), "unsupported VAT rate"),
        withholdingTenths: z
          .int()
          .refine((t) => SUPPORTED_WITHHOLDING_TENTHS.includes(t), "unsupported withholding"),
      }),
    )
    .min(1)
    .max(500),
});
export type DocumentFields = z.infer<typeof documentFieldsSchema>;

/**
 * Slice 9: the only stored file types; decided by the bytes, never by the client's type.
 * ADR-0010 §2: `application/xml` is a UBL-TR Invoice that passed the safe parser.
 */
export const UPLOAD_MIMES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/xml",
] as const;
export type UploadMime = (typeof UPLOAD_MIMES)[number];

/** ADR-0010 §12: how a document's fields were read; written explicitly on every insert. */
export const DOCUMENT_SOURCES = ["LLM", "EINVOICE_XML"] as const;
export type DocumentSource = (typeof DOCUMENT_SOURCES)[number];
/** ADR-0010 §11 (E1): bounds on untrusted XML text that reaches the DB, audit or UI. */
export const EINVOICE_CODE_MAX = 64;
export const SUPPLIER_NAME_MAX = 256;

const MiB = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 10 * MiB;
/** ADR-0010 §4: e-Fatura XML limit (largest GİB sample 294,635 B); over it → 413 before parsing. */
export const MAX_EINVOICE_XML_BYTES = 5 * MiB;
/** Images stay within the model's per-image limit; a larger one could only fail as PARSE_FAILED. */
export const MAX_BYTES_BY_MIME: Readonly<Record<UploadMime, number>> = {
  "application/pdf": MAX_UPLOAD_BYTES,
  "image/png": 5 * MiB,
  "image/jpeg": 5 * MiB,
  "application/xml": MAX_EINVOICE_XML_BYTES,
};

// Size and type are checked by the shell on the bytes (AC9.2: 413/415), not here (400).
export const uploadFormSchema = z.object({
  departmentId: z.uuid(),
  file: z
    .instanceof(File)
    .refine((f) => f.name.length <= 255 && noNul(f.name), "invalid file name"),
});

export const documentIdParamSchema = z.object({ id: z.uuid() });

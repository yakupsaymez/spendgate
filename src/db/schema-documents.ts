import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  AUDIT_EVENTS,
  DOCUMENT_SOURCES,
  DOCUMENT_STATUSES,
  type DocumentSource,
  EINVOICE_CODE_MAX,
  LIVE_STATUSES,
  QUARANTINE_REASONS,
  SIGNATURE_STATUSES,
  SIGNATURE_TRUSTS,
  type SignatureTrust,
  SUPPLIER_NAME_MAX,
  UPLOAD_MIMES,
} from "../contracts/documents";
import { departments, minor, users } from "./schema-core";

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(", ");
const CODE_PATTERN = `'^[A-Z0-9_]{1,${EINVOICE_CODE_MAX}}$'`;

/** Document intake tables (documents, lines, audit trail); re-exported by `schema.ts`. */
export const documentStatus = pgEnum("document_status", DOCUMENT_STATUSES);
export const quarantineReason = pgEnum("quarantine_reason", QUARANTINE_REASONS);
export const auditEvent = pgEnum("audit_event", AUDIT_EVENTS);
export const signatureStatus = pgEnum("signature_status", SIGNATURE_STATUSES);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: documentStatus("status").notNull().default("UPLOADED"),
    quarantineReason: quarantineReason("quarantine_reason"),
    departmentId: uuid("department_id")
      .notNull()
      .references(() => departments.id),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    fileName: text("file_name").notNull(),
    // Extraction fields stay NULL when extraction failed (PARSE_FAILED).
    supplierTaxId: text("supplier_tax_id"),
    invoiceNo: text("invoice_no"),
    // D1 duplicate key part; derived from invoiceNo by `normalizeInvoiceNo`.
    invoiceNoNormalized: text("invoice_no_normalized"),
    invoiceDate: date("invoice_date", { mode: "string" }),
    currency: text("currency"),
    netMinor: minor("net_minor"),
    vatMinor: minor("vat_minor"),
    grossMinor: minor("gross_minor"),
    // AC10.1/AC10.2 (ADR-0004 §5): header discount, withheld VAT and payable; NULL like net when unparsed.
    documentDiscountMinor: minor("document_discount_minor"),
    withheldVatMinor: minor("withheld_vat_minor"),
    payableMinor: minor("payable_minor"),
    manuallyCorrected: boolean("manually_corrected").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Slice 9: the stored upload. All four NULL for documents from before file storage.
    fileSha256: text("file_sha256"),
    fileMime: text("file_mime"),
    fileSizeBytes: integer("file_size_bytes"),
    fileStorageKey: text("file_storage_key"),
    // ADR-0010 §12 (Slice 15): field source and the e-Fatura header read from the XML.
    // No default (ADR-0010 §12): every insert names its source, so an XML path cannot pass as LLM.
    source: text("source").$type<DocumentSource>().notNull(),
    supplierName: text("supplier_name"),
    einvoiceProfile: text("einvoice_profile"),
    einvoiceType: text("einvoice_type"),
    // AC16.1 (Slice 16): the e-Fatura's ETTN (cbc:UUID), canonical lower case; NULL on the LLM path
    // and on XML PARSE_FAILED. A second duplicate key, held only by live documents.
    ettn: uuid("ettn"),
    // AC20.4 (Slice 20, ADR-0013 §5): set once by the retention job; the file is then "expected
    // missing" for previews (410), backups and restores. Only the cleanup job deletes files.
    filePurgedAt: timestamp("file_purged_at", { withTimezone: true }),
    // ADR-0016 §7–§8 (Slice 23): the e-Fatura signature. Signer columns are personal data (R1–R3).
    signatureStatus: signatureStatus("signature_status").notNull().default("NOT_CHECKED"),
    signerName: text("signer_name"),
    signerId: text("signer_id"),
    signerCertSerial: text("signer_cert_serial"),
    signatureTrust: text("signature_trust").$type<SignatureTrust>(),
  },
  (t) => [
    index("documents_created_at_idx").on(t.createdAt),
    check(
      "documents_file_all_or_none",
      sql`num_nonnulls(${t.fileSha256}, ${t.fileMime}, ${t.fileSizeBytes}, ${t.fileStorageKey}) IN (0, 4)`,
    ),
    check("documents_file_sha256_hex", sql`${t.fileSha256} ~ '^[0-9a-f]{64}$'`),
    check(
      "documents_file_mime_known",
      sql`${t.fileMime} IN (${sql.raw(UPLOAD_MIMES.map((m) => `'${m}'`).join(", "))})`,
    ),
    check("documents_file_size_range", sql`${t.fileSizeBytes} BETWEEN 1 AND 10485760`),
    // Content-addressed: the key is derived from the hash, so no path can come from elsewhere.
    check(
      "documents_file_key_derived",
      sql`${t.fileStorageKey} = substr(${t.fileSha256}, 1, 2) || '/' || ${t.fileSha256}`,
    ),
    // AC20.4: only a discarded or an unparseable document with a stored file is ever marked.
    check(
      "documents_file_purge_allowed",
      sql`${t.filePurgedAt} IS NULL OR (${t.fileStorageKey} IS NOT NULL AND (${t.status} = 'DISCARDED'
        OR (${t.status} = 'QUARANTINED' AND ${t.quarantineReason} = 'PARSE_FAILED')))`,
    ),
    // Any status that passed extraction must carry a complete header (defence in depth for M4).
    check(
      "documents_extracted_fields_present",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        ${t.supplierTaxId} IS NOT NULL AND ${t.invoiceNo} IS NOT NULL AND ${t.invoiceDate} IS NOT NULL
        AND ${t.currency} IS NOT NULL AND ${t.netMinor} IS NOT NULL AND ${t.vatMinor} IS NOT NULL
        AND ${t.grossMinor} IS NOT NULL)`,
    ),
    // AC10.1/AC10.2: a document that passed validation carries its discount and withholding, and
    // the payable amount is exactly gross − withheld (defence in depth for the 0-tolerance check).
    check(
      "documents_passed_payable_consistent",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED') OR (
        ${t.documentDiscountMinor} IS NOT NULL AND ${t.withheldVatMinor} IS NOT NULL
        AND ${t.payableMinor} = ${t.grossMinor} - ${t.withheldVatMinor})`,
    ),
    // D1/D2: a live document always carries a valid, non-empty duplicate key.
    check(
      "documents_live_key_valid",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        ${t.invoiceNoNormalized} IS NOT NULL AND ${t.invoiceNoNormalized} <> ''
        AND ${t.supplierTaxId} ~ '^[0-9]{10,11}$')`,
    ),
    // M1/ADR-0003: TRY is enforced only once validation passed; quarantined USD (AC1.7) still persists.
    check(
      "documents_passed_currency_try",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR ${t.currency} = 'TRY'`,
    ),
    // ADR-0010 §12: the source, its file type and the e-Fatura header agree; E1 bounds repeated.
    check("documents_source_known", sql`${t.source} IN (${sql.raw(quoted(DOCUMENT_SOURCES))})`),
    check(
      "documents_xml_source_has_xml_file",
      sql`${t.source} <> 'EINVOICE_XML' OR ${t.fileMime} = 'application/xml'`,
    ),
    check(
      "documents_xml_file_has_xml_source",
      sql`${t.fileMime} IS DISTINCT FROM 'application/xml' OR ${t.source} = 'EINVOICE_XML'`,
    ),
    check(
      "documents_passed_einvoice_header_present",
      sql`${t.source} <> 'EINVOICE_XML'
        OR ${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR (${t.einvoiceProfile} IS NOT NULL AND ${t.einvoiceType} IS NOT NULL)`,
    ),
    check(
      "documents_einvoice_codes_bounded",
      sql`${t.einvoiceProfile} ~ ${sql.raw(CODE_PATTERN)} AND ${t.einvoiceType} ~ ${sql.raw(CODE_PATTERN)}`,
    ),
    check(
      "documents_supplier_name_bounded",
      sql`char_length(${t.supplierName}) <= ${sql.raw(String(SUPPLIER_NAME_MAX))}`,
    ),
    // AC16.1 (ADR-0008 §3): only an e-Fatura carries an ETTN.
    check("documents_ettn_xml_only", sql`${t.source} = 'EINVOICE_XML' OR ${t.ettn} IS NULL`),
    // Slice 16 E1 (contract): a passed e-Fatura carries its ETTN, as ADR-0010 §12 (2) its header.
    check(
      "documents_passed_einvoice_ettn_present",
      sql`${t.source} <> 'EINVOICE_XML'
        OR ${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR ${t.ettn} IS NOT NULL`,
    ),
    // Slice 16 E2 (#72, AC16.5): an e-Fatura's fields are never corrected by hand.
    check(
      "documents_xml_not_manually_corrected",
      sql`${t.source} <> 'EINVOICE_XML' OR ${t.manuallyCorrected} = false`,
    ),
    // ADR-0016 §7, AC23.9: only an e-Fatura is checked. The new enum value is compared as text:
    // the migrator runs pending files in one transaction, where 0028's value is not yet usable.
    check(
      "documents_signature_xml_only",
      sql`${t.source} = 'EINVOICE_XML' OR ${t.signatureStatus} = 'NOT_CHECKED'`,
    ),
    check(
      "documents_signature_reason_status",
      sql`${t.quarantineReason}::text IS DISTINCT FROM 'SIGNATURE_INVALID'
        OR ${t.signatureStatus} IN ('INVALID', 'UNTRUSTED', 'MISSING')`,
    ),
    check(
      "documents_signer_only_when_signed",
      sql`${t.signatureStatus} NOT IN ('NOT_CHECKED', 'MISSING')
        OR num_nonnulls(${t.signerName}, ${t.signerId}, ${t.signerCertSerial}, ${t.signatureTrust}) = 0`,
    ),
    check(
      "documents_signature_trust_valid_only",
      sql`(${t.signatureStatus} = 'VALID') = (${t.signatureTrust} IS NOT NULL)
        AND (${t.signatureTrust} IS NULL OR ${t.signatureTrust} IN (${sql.raw(quoted(SIGNATURE_TRUSTS))}))`,
    ),
    // D2: only live documents hold the key; DISCARDED/REJECTED/REVERSED/QUARANTINED free it.
    uniqueIndex("documents_duplicate_key_idx")
      .on(t.supplierTaxId, t.invoiceNoNormalized)
      .where(sql`${t.status} IN (${sql.raw(LIVE_STATUSES.map((s) => `'${s}'`).join(", "))})`),
    // ADR-0004 §4: a file is held only by a live document; closed or unparsed ones free it.
    uniqueIndex("documents_file_sha256_live_idx")
      .on(t.fileSha256)
      .where(
        sql`${t.fileSha256} IS NOT NULL AND ${t.status} IN (${sql.raw(LIVE_STATUSES.map((s) => `'${s}'`).join(", "))})`,
      ),
    // AC16.1 (D2 for the ETTN): a live document holds its ETTN; the others free it.
    uniqueIndex("documents_ettn_live_idx")
      .on(t.ettn)
      .where(sql`${t.status} IN (${sql.raw(LIVE_STATUSES.map((s) => `'${s}'`).join(", "))})`),
  ],
);

export const documentLines = pgTable(
  "document_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    description: text("description").notNull(),
    quantityMilli: minor("quantity_milli").notNull(),
    unitPriceMinor: minor("unit_price_minor").notNull(),
    discountMinor: minor("discount_minor").notNull(),
    vatRate: integer("vat_rate").notNull(),
    // AC10.1: VAT withholding ratio in tenths (0 = none).
    withholdingTenths: integer("withholding_tenths").notNull().default(0),
    // Values read by the extractor (untrusted).
    netMinorRead: minor("net_minor_read").notNull(),
    vatMinorRead: minor("vat_minor_read").notNull(),
    // Values computed by the domain (M2).
    netMinor: minor("net_minor").notNull(),
    vatMinor: minor("vat_minor").notNull(),
  },
  (t) => [
    uniqueIndex("document_lines_document_position_idx").on(t.documentId, t.position),
    check("document_lines_withholding_tenths_range", sql`${t.withholdingTenths} BETWEEN 0 AND 10`),
  ],
);

/** Append-only: DB triggers reject UPDATE/DELETE (drizzle/0001) and TRUNCATE (drizzle/0031). */
export const auditEvents = pgTable(
  "audit_events",
  {
    // Monotonic identity gives a stable order for events written in the same transaction.
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id),
    // NULL actor = SYSTEM.
    actorId: uuid("actor_id").references(() => users.id),
    event: auditEvent("event").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_events_document_idx").on(t.documentId, t.id)],
);

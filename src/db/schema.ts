import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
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
import { CURRENCY, LEDGER_KINDS, OUTBOX_KINDS, RELEASE_REASONS } from "../contracts/budget";
import {
  AUDIT_EVENTS,
  DOCUMENT_STATUSES,
  LIVE_STATUSES,
  QUARANTINE_REASONS,
  UPLOAD_MIMES,
} from "../contracts/documents";
import { departments, minor, users } from "./schema-core";

export * from "./schema-core";

export const documentStatus = pgEnum("document_status", DOCUMENT_STATUSES);
export const quarantineReason = pgEnum("quarantine_reason", QUARANTINE_REASONS);
export const auditEvent = pgEnum("audit_event", AUDIT_EVENTS);
export const releaseReason = pgEnum("release_reason", RELEASE_REASONS);
export const ledgerKind = pgEnum("ledger_kind", LEDGER_KINDS);
export const outboxKind = pgEnum("outbox_kind", OUTBOX_KINDS);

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

/** Append-only: UPDATE/DELETE are rejected by a DB trigger (see drizzle/0001). */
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

/** E1: one envelope per department and calendar month. Balance is never stored (ADR-0002 §3). */
export const budgetEnvelopes = pgTable(
  "budget_envelopes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    departmentId: uuid("department_id")
      .notNull()
      .references(() => departments.id),
    period: text("period").notNull(),
    limitMinor: minor("limit_minor").notNull(),
    currency: text("currency").notNull().default(CURRENCY),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // AC10.3/AC10.4: NULL = open. A closed period takes no SUBMIT and no limit change; REVERSE stays.
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => users.id),
  },
  (t) => [
    check("budget_envelopes_closed_paired", sql`(${t.closedAt} IS NULL) = (${t.closedBy} IS NULL)`),
    uniqueIndex("budget_envelopes_department_period_idx").on(t.departmentId, t.period),
    check("budget_envelopes_period_format", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("budget_envelopes_limit_nonnegative", sql`${t.limitMinor} >= 0`),
    check("budget_envelopes_currency_try", sql`${t.currency} = 'TRY'`),
  ],
);

export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id),
    envelopeId: uuid("envelope_id")
      .notNull()
      .references(() => budgetEnvelopes.id),
    amountMinor: minor("amount_minor").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releaseReason: releaseReason("release_reason"),
    currency: text("currency").notNull().default(CURRENCY),
  },
  (t) => [
    // A document holds at most one active reservation.
    uniqueIndex("reservations_active_document_idx")
      .on(t.documentId)
      .where(sql`${t.releasedAt} IS NULL`),
    index("reservations_envelope_idx").on(t.envelopeId),
    check("reservations_amount_nonnegative", sql`${t.amountMinor} >= 0`),
    check("reservations_currency_try", sql`${t.currency} = 'TRY'`),
    check(
      "reservations_release_consistent",
      sql`(${t.releasedAt} IS NULL) = (${t.releaseReason} IS NULL)`,
    ),
  ],
);

/** A1: only the SHA-256 hex of the raw token is stored; single use via `consumed_at`. */
export const approvalTokens = pgTable("approval_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  reservationId: uuid("reservation_id")
    .notNull()
    .unique()
    .references(() => reservations.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

/** A2 + ADR-0005: leased delivery; `next_attempt_at` NULL = no further attempt (sent or closed). */
export const outboxMessages = pgTable(
  "outbox_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: outboxKind("kind").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id),
    approvalTokenId: uuid("approval_token_id").references(() => approvalTokens.id),
    recipient: text("recipient").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index("outbox_messages_due_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.sentAt} IS NULL AND ${t.nextAttemptAt} IS NOT NULL`),
    check("outbox_messages_attempts_nonnegative", sql`${t.attemptCount} >= 0`),
    check(
      "outbox_messages_token_or_legacy",
      sql`${t.approvalTokenId} IS NOT NULL OR ${t.lastError} IS NOT DISTINCT FROM 'LEGACY_PRE_V2'`,
    ),
    check("outbox_messages_sent_is_final", sql`${t.sentAt} IS NULL OR ${t.nextAttemptAt} IS NULL`),
    // An open row is always scheduled; a closed one says why (sent, or a terminal last_error).
    check(
      "outbox_messages_scheduled_or_final",
      sql`${t.nextAttemptAt} IS NOT NULL OR ${t.sentAt} IS NOT NULL OR ${t.lastError} IS NOT NULL`,
    ),
  ],
);

/** L1: append-only; UPDATE/DELETE are rejected by a DB trigger (see drizzle/0003). */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    envelopeId: uuid("envelope_id")
      .notNull()
      .references(() => budgetEnvelopes.id),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id),
    amountMinor: minor("amount_minor").notNull(),
    kind: ledgerKind("kind").notNull(),
    reversesEntryId: uuid("reverses_entry_id").references((): AnyPgColumn => ledgerEntries.id),
    // NULL for APPROVER postings: the approver has no user account.
    actorId: uuid("actor_id").references(() => users.id),
    reason: text("reason"),
    currency: text("currency").notNull().default(CURRENCY),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ledger_entries_envelope_idx").on(t.envelopeId),
    // L3: at most one reversal per entry.
    uniqueIndex("ledger_entries_reverses_entry_idx").on(t.reversesEntryId),
    check("ledger_entries_currency_try", sql`${t.currency} = 'TRY'`),
    check(
      "ledger_entries_sign_matches_kind",
      sql`(${t.kind} = 'POSTING' AND ${t.amountMinor} >= 0 AND ${t.reversesEntryId} IS NULL)
        OR (${t.kind} = 'REVERSAL' AND ${t.amountMinor} <= 0 AND ${t.reversesEntryId} IS NOT NULL)`,
    ),
  ],
);

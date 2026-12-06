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
import { ROLES } from "../contracts/auth";
import {
  AUDIT_EVENTS,
  DOCUMENT_STATUSES,
  LIVE_STATUSES,
  QUARANTINE_REASONS,
} from "../contracts/documents";

export const userRole = pgEnum("user_role", ROLES);
export const documentStatus = pgEnum("document_status", DOCUMENT_STATUSES);
export const quarantineReason = pgEnum("quarantine_reason", QUARANTINE_REASONS);
export const auditEvent = pgEnum("audit_event", AUDIT_EVENTS);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  // SHA-256 hex of the random session token; the raw token only lives in the cookie.
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const departments = pgTable("departments", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  approverEmail: text("approver_email").notNull(),
});

const minor = (name: string) => bigint(name, { mode: "number" });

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
    manuallyCorrected: boolean("manually_corrected").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("documents_created_at_idx").on(t.createdAt),
    // Any status that passed extraction must carry a complete header (defence in depth for M4).
    check(
      "documents_extracted_fields_present",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        ${t.supplierTaxId} IS NOT NULL AND ${t.invoiceNo} IS NOT NULL AND ${t.invoiceDate} IS NOT NULL
        AND ${t.currency} IS NOT NULL AND ${t.netMinor} IS NOT NULL AND ${t.vatMinor} IS NOT NULL
        AND ${t.grossMinor} IS NOT NULL)`,
    ),
    // D1/D2: a live document always carries a valid, non-empty duplicate key.
    check(
      "documents_live_key_valid",
      sql`${t.status} NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        ${t.invoiceNoNormalized} IS NOT NULL AND ${t.invoiceNoNormalized} <> ''
        AND ${t.supplierTaxId} ~ '^[0-9]{10,11}$')`,
    ),
    // D2: only live documents hold the key; DISCARDED/REJECTED/REVERSED/QUARANTINED free it.
    uniqueIndex("documents_duplicate_key_idx")
      .on(t.supplierTaxId, t.invoiceNoNormalized)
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
    // Values read by the extractor (untrusted).
    netMinorRead: minor("net_minor_read").notNull(),
    vatMinorRead: minor("vat_minor_read").notNull(),
    // Values computed by the domain (M2).
    netMinor: minor("net_minor").notNull(),
    vatMinor: minor("vat_minor").notNull(),
  },
  (t) => [uniqueIndex("document_lines_document_position_idx").on(t.documentId, t.position)],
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

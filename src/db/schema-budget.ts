import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  APPROVER_ROLES,
  CURRENCY,
  LEDGER_KINDS,
  OUTBOX_KINDS,
  RELEASE_REASONS,
} from "../contracts/budget";
import { departments, minor, users } from "./schema-core";
import { documents } from "./schema-documents";

/** Budget, approval, outbox and ledger tables; re-exported by `schema.ts`. */
export const releaseReason = pgEnum("release_reason", RELEASE_REASONS);
export const ledgerKind = pgEnum("ledger_kind", LEDGER_KINDS);
export const outboxKind = pgEnum("outbox_kind", OUTBOX_KINDS);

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

/**
 * A1: only the SHA-256 hex of the raw token is stored. `consumed_at` means "no longer usable"
 * (decided, or replaced by a resend), not "decided" (ADR-0011 §7). ADR-0008 §7: one reservation
 * holds at most one usable token per role.
 */
export const approvalTokens = pgTable(
  "approval_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    approverRole: text("approver_role", { enum: APPROVER_ROLES }).notNull().default("PRIMARY"),
    approverEmail: text("approver_email").notNull(),
  },
  (t) => [
    uniqueIndex("approval_tokens_usable_role_idx")
      .on(t.reservationId, t.approverRole)
      .where(sql`${t.consumedAt} IS NULL`),
    // AC23C.2 (#92): the partial index above does not serve reads that include consumed tokens.
    index("approval_tokens_reservation_idx").on(t.reservationId),
    check("approval_tokens_role_known", sql`${t.approverRole} IN ('PRIMARY', 'BACKUP')`),
  ],
);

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

/** L1: append-only; DB triggers reject UPDATE/DELETE (drizzle/0003) and TRUNCATE (drizzle/0031). */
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

import { z } from "zod";
import { ROLES } from "./auth";
import { APPROVER_ROLES } from "./budget";
import {
  DOCUMENT_SOURCES,
  DOCUMENT_STATUSES,
  type DocumentStatus,
  QUARANTINE_REASONS,
} from "./documents";

/**
 * ADR-0026 §1: open work or closed. Every status must choose a side here (a new one breaks the
 * build), because a document wrongly read as closed could drop off the desk unseen.
 */
const DESK_SIDE = {
  UPLOADED: "OPEN",
  EXTRACTED: "OPEN",
  QUARANTINED: "OPEN",
  RESERVED: "OPEN",
  // Its approval window ended, but it can be submitted again (state table row 15).
  EXPIRED: "OPEN",
  POSTED: "CLOSED",
  REJECTED: "CLOSED",
  REVERSED: "CLOSED",
  DISCARDED: "CLOSED",
} as const satisfies Record<DocumentStatus, "OPEN" | "CLOSED">;
type ClosedStatus = {
  [K in DocumentStatus]: (typeof DESK_SIDE)[K] extends "CLOSED" ? K : never;
}[DocumentStatus];
export const CLOSED_STATUSES = DOCUMENT_STATUSES.filter(
  (s): s is ClosedStatus => DESK_SIDE[s] === "CLOSED",
);

/** Pre-submit budget preview outcomes; informational only, SUBMIT decides under lock. */
const PRECHECK_KINDS = ["OK", "SHORT", "NO_ENVELOPE", "PERIOD_CLOSED"] as const;
export type PrecheckKind = (typeof PRECHECK_KINDS)[number];

/** M3 gate checks, in the order the domain reports them. */
const CHECK_KINDS = [
  "lineNet",
  "lineVat",
  "discountCap",
  "netSum",
  "vatSum",
  "withheldSum",
  "headerGross",
  "headerPayable",
] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

const minor = z.int();
const nullableMinor = minor.nullable();
/** Timestamps travel as ISO 8601 strings; the server hands in driver `Date`s. */
const instant = z
  .union([z.iso.datetime({ offset: true }), z.date()])
  .transform((v) => (typeof v === "string" ? v : v.toISOString()));

const failingCheckSchema = z.object({
  kind: z.enum(CHECK_KINDS),
  line: z.int().nonnegative().nullable(),
  read: minor,
  computed: minor,
  difference: minor,
  tolerance: minor,
});

const precheckSchema = z.object({
  kind: z.enum(PRECHECK_KINDS),
  limitMinor: nullableMinor,
  reservedMinor: nullableMinor,
  ledgerMinor: nullableMinor,
  availableMinor: nullableMinor,
  shortMinor: nullableMinor,
});

/** AC18.1: what went wrong with an approval email, in words the operator can act on. */
const DELIVERY_ERROR_CLASSES = [
  "TIMEOUT",
  "CONNECTION",
  "AUTH",
  "RECIPIENT_REJECTED",
  "OTHER",
] as const;
export type DeliveryErrorClass = (typeof DELIVERY_ERROR_CLASSES)[number];

/** ADR-0011 §1: a usable approval link whose email the worker gave up on. */
const deliveryFailureSchema = z.object({
  role: z.enum(APPROVER_ROLES),
  recipient: z.string(),
  errorClass: z.enum(DELIVERY_ERROR_CLASSES),
});
export type DeliveryFailure = z.output<typeof deliveryFailureSchema>;

/**
 * ADR-0011 §3: who a resend for `role` would reach (the department's current address), and
 * whether it can be made (a usable link exists and the department still has that address).
 * AC26.6: how often the role's link was sent again on this reservation (the first one does not
 * count), and whether it has a link at all: a backup added after SUBMIT has none.
 */
const resendTargetSchema = z.object({
  role: z.enum(APPROVER_ROLES),
  recipient: z.string(),
  usable: z.boolean(),
  resendCount: z.int().nonnegative(),
  hasLink: z.boolean(),
});
export type ResendTarget = z.output<typeof resendTargetSchema>;

/**
 * AC20.1 / ADR-0013 §2: a tax id in a list or on the approver screen is a 10-digit VKN or a masked
 * 11-digit TCKN (`123******45`); a full TCKN fails the response contract.
 */
const listTaxIdSchema = z
  .string()
  .regex(/^(\d{10}|\d{3}\*{6}\d{2})$/, "VKN or masked TCKN")
  .nullable();

/**
 * AC26.1 / ADR-0026 §1: when a closed document closed and who decided it. `closedAt` is the last
 * step (the decision, the reversal or the discard); `decidedAt` stays the approver's decision after
 * a reversal. A value whose source was never written is null, never guessed.
 */
const closingSchema = z.object({
  closedAt: instant.nullable(),
  decidedAt: instant.nullable(),
  decidedByRole: z.enum(APPROVER_ROLES).nullable(),
  reversalReason: z.string().nullable(),
});

/** D1, AC16.1, AC9.3: tax id + invoice number, the e-Fatura's ETTN, or the file itself. */
export const DUPLICATE_KEYS = ["D1", "ETTN", "FILE"] as const;
/** AC26.2 / ADR-0026 §3: the document registered under the key a duplicate collided on. */
const registeredDocumentSchema = z.object({
  id: z.uuid(),
  status: z.enum(DOCUMENT_STATUSES),
  invoiceDate: z.string().nullable(),
  key: z.enum(DUPLICATE_KEYS),
});
export type RegisteredDocument = z.output<typeof registeredDocumentSchema>;

/** One row of the operator desk: everything the list shows without opening the document. */
export const deskRowSchema = z.object({
  id: z.uuid(),
  fileName: z.string(),
  status: z.enum(DOCUMENT_STATUSES),
  quarantineReason: z.enum(QUARANTINE_REASONS).nullable(),
  manuallyCorrected: z.boolean(),
  createdAt: instant,
  source: z.enum(DOCUMENT_SOURCES),
  invoiceNo: z.string().nullable(),
  supplierTaxId: listTaxIdSchema,
  /** AC26.2: read from an e-Fatura only; null when none was stored. */
  supplierName: z.string().nullable(),
  einvoiceProfile: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  period: z.string().nullable(),
  /** As read: a quarantined document may carry a currency other than TRY (AC1.7). */
  currency: z.string().nullable(),
  departmentId: z.uuid(),
  departmentName: z.string(),
  /** AC8.4: the document stays readable; new money into the department is refused. */
  departmentArchived: z.boolean(),
  netMinor: nullableMinor,
  grossMinor: nullableMinor,
  expiresAt: instant.nullable(),
  /** Null while the document is open work. */
  closing: closingSchema.nullable(),
  failingCheck: failingCheckSchema.nullable(),
  failingCount: z.int().nonnegative(),
  checkCount: z.int().nonnegative(),
  duplicateOf: z.object({ id: z.uuid(), invoiceDate: z.string().nullable() }).nullable(),
  registeredDocument: registeredDocumentSchema.nullable(),
  precheck: precheckSchema.nullable(),
  /** Empty unless the document is RESERVED and an approval email could not be delivered. */
  deliveryFailures: z.array(deliveryFailureSchema),
  /** Empty unless RESERVED; PRIMARY first. Never a token or a link. */
  resendTargets: z.array(resendTargetSchema),
});
export type DeskRow = z.output<typeof deskRowSchema>;

/**
 * ADR-0024 §4: how many closed documents the desk lists beyond the current month's (and week's),
 * newest first. Open work and the current window are never cut (AC26.3); an older closed document
 * is reachable by id only.
 */
export const DESK_LIMIT = 200;

const postingSchema = z.object({
  documentId: z.uuid(),
  invoiceNo: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  supplierTaxId: listTaxIdSchema,
  netMinor: minor,
  status: z.enum(DOCUMENT_STATUSES),
  reversible: z.boolean(),
  postedAt: instant,
});

const reversalSchema = z.object({
  documentId: z.uuid(),
  invoiceNo: z.string().nullable(),
  amountMinor: minor,
  reason: z.string(),
  actorRole: z.enum(ROLES).nullable(),
  createdAt: instant,
});

/** FINANCE ledger view per envelope; roles only, never e-mail addresses. */
export const envelopeLedgerSchema = z.object({
  envelopeId: z.uuid(),
  postings: z.array(postingSchema),
  reversals: z.array(reversalSchema),
});
export type EnvelopeLedger = z.output<typeof envelopeLedgerSchema>;

/**
 * AC20.1: the tax-id part of the responses that had no Zod contract (ledger page row, approver
 * view and each of its supplierTaxId corrections). The server parses them before answering.
 */
export const listedTaxIdSchema = z.object({ supplierTaxId: listTaxIdSchema });

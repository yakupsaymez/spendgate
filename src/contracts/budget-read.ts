import { z } from "zod";
import { ROLES } from "./auth";
import { APPROVER_ROLES, LEDGER_KINDS, PERIOD_PATTERN } from "./budget";
import { listedTaxIdSchema } from "./desk";

const instant = z.date().transform((d) => d.toISOString());

/** Without a period the server answers the current Europe/Istanbul month. */
export const budgetMonthQuerySchema = z.object({
  period: z.string().regex(PERIOD_PATTERN, "period must be YYYY-MM").optional(),
});

/** What a waiting and a blocked document both say; never an address or a full TCKN (AC20.1). */
const listedDocument = z.object({
  documentId: z.uuid(),
  fileName: z.string(),
  invoiceNo: z.string().nullable(),
  supplierName: z.string().nullable(),
  supplierTaxId: listedTaxIdSchema.shape.supplierTaxId,
  invoiceDate: z.string(),
  amountMinor: z.int(),
});

const pendingSchema = listedDocument.extend({ submittedAt: instant, expiresAt: instant });

/** Why SUBMIT would refuse it now; `shortMinor` only for SHORT. */
const unsubmittableSchema = listedDocument.extend({
  reason: z.enum(["DEPARTMENT_ARCHIVED", "NO_ENVELOPE", "PERIOD_CLOSED", "SHORT"]),
  shortMinor: z.int().nullable(),
});

/** `GET /budget/month` (AC34.1, AC34.4). */
export const budgetMonthSchema = z.object({
  period: z.string(),
  departments: z.array(
    z.object({
      departmentId: z.uuid(),
      departmentName: z.string(),
      /** An archived department is listed only for a month it has an envelope in. */
      departmentArchived: z.boolean(),
      envelope: z
        .object({
          id: z.uuid(),
          limitMinor: z.int(),
          reservedMinor: z.int(),
          ledgerMinor: z.int(),
          availableMinor: z.int(),
          closedAt: instant.nullable(),
        })
        .nullable(),
      /** Holding budget, earliest deadline first. */
      pending: z.array(pendingSchema),
      /** Submittable by status but refused; newest first. Not part of any total. */
      unsubmittable: z.array(unsubmittableSchema),
    }),
  ),
});

/**
 * One row of the FINANCE ledger page (AC34.2, AC34.3). Roles only, never an e-mail address; the tax
 * id is a VKN or a masked TCKN (AC20.1).
 */
export const ledgerEntrySchema = z.object({
  id: z.uuid(),
  createdAt: instant,
  period: z.string(),
  departmentName: z.string(),
  kind: z.enum(LEDGER_KINDS),
  documentId: z.uuid(),
  invoiceNo: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  supplierName: z.string().nullable(),
  supplierTaxId: listedTaxIdSchema.shape.supplierTaxId,
  amountMinor: z.int(),
  /**
   * Sum of the period's and department's entries from the oldest up to this one; null when one kind
   * is listed, because the rows shown would not add up to it.
   */
  runningMinor: z.int().nullable(),
  reason: z.string(),
  /** The user who wrote the entry; null on a POSTING, whose approver has no user account. */
  actorRole: z.enum(ROLES).nullable(),
  /** POSTING only: the deciding link's role; null for approvals recorded without one. */
  approverRole: z.enum(APPROVER_ROLES).nullable(),
  /** True on a POSTING that has a reversal. */
  reversed: z.boolean(),
});

import { z } from "zod";
import { ROLES } from "./auth";
import { APPROVER_ROLES, LEDGER_KINDS } from "./budget";
import { listedTaxIdSchema } from "./desk";

/**
 * One row of the FINANCE ledger page (AC34.2, AC34.3). Roles only, never an e-mail address; the tax
 * id is a VKN or a masked TCKN (AC20.1).
 */
export const ledgerEntrySchema = z.object({
  id: z.uuid(),
  createdAt: z.date().transform((d) => d.toISOString()),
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

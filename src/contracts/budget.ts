import { z } from "zod";

export const RELEASE_REASONS = ["APPROVED", "REJECTED", "EXPIRED"] as const;
export const LEDGER_KINDS = ["POSTING", "REVERSAL"] as const;
export const OUTBOX_KINDS = ["APPROVAL_LINK"] as const;
/** ADR-0008 §7: the department's approver and its optional backup. */
export const APPROVER_ROLES = ["PRIMARY", "BACKUP"] as const;
export type ApproverRole = (typeof APPROVER_ROLES)[number];

/** M1 / ADR-0003: the only currency money tables store; pinned by their `*_currency_try` CHECKs. */
export const CURRENCY = "TRY" as const;
export const currencySchema = z.literal(CURRENCY);

/** E1: a calendar month, `YYYY-MM`. */
export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** FINANCE sets the limit of one department's monthly envelope (E1, E5). */
export const envelopeInputSchema = z.object({
  departmentId: z.uuid(),
  period: z.string().regex(PERIOD_PATTERN, "period must be YYYY-MM"),
  limitMinor: z.int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema.default(CURRENCY),
});

export const envelopeIdParamSchema = z.object({ id: z.uuid() });

/** A1: 32 random bytes, base64url without padding. */
export const approvalTokenParamSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "malformed approval token"),
});

/** ADR-0011 (AC18.2): OPERATOR renews one recipient's approval link. */
export const resendInputSchema = z.object({ role: z.enum(APPROVER_ROLES) });

/** L4: FINANCE reverses a POSTED entry only with a non-blank reason. */
export const reverseInputSchema = z.object({
  reason: z.string().trim().min(1, "reason is required").max(500),
});

/** AC10.5: ledger filter; the period is the envelope's month, not the entry's creation month. */
export const ledgerFilterSchema = z.object({
  period: z.string().regex(PERIOD_PATTERN, "period must be YYYY-MM").optional(),
  departmentId: z.uuid().optional(),
  kind: z.enum(LEDGER_KINDS).optional(),
});
export type LedgerFilter = z.infer<typeof ledgerFilterSchema>;

const LEDGER_PAGE_MAX = 100;
export const ledgerPageSchema = ledgerFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(LEDGER_PAGE_MAX).default(25),
});

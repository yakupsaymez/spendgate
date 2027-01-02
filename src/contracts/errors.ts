import { z } from "zod";

/**
 * Machine-readable `error` codes of every non-2xx JSON body the API returns. Server routes mark
 * each code with `satisfies ApiErrorCode`, and the UI labels them with `Record<ApiErrorCode, …>`,
 * so adding a code without a label breaks `tsc`.
 */
export const API_ERROR_CODES = [
  "INVALID_CREDENTIALS",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_TRANSITION",
  "UNKNOWN_DEPARTMENT",
  "ENVELOPE_NOT_FOUND",
  "INSUFFICIENT_BUDGET",
  "LIMIT_BELOW_COMMITTED",
  "REASON_REQUIRED",
  "TOKEN_GONE",
  "EMAIL_ALREADY_EXISTS",
  "DEPARTMENT_ALREADY_EXISTS",
  "DEPARTMENT_ARCHIVED",
  /** ADR-0024 §3: the department changed since the edit form was opened. */
  "DEPARTMENT_CHANGED",
  "LAST_FINANCE_ADMIN",
  "USER_DISABLED",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_FILE_TYPE",
  "DUPLICATE_FILE",
  /** AC15.11: an e-Fatura's fields are read-only; only its department may change. */
  "FIELDS_LOCKED",
  "OPEN_RESERVATIONS_EXIST",
  "PERIOD_CLOSED",
  "PERIOD_NOT_ENDED",
  "RATE_LIMITED",
  "FORBIDDEN_ORIGIN",
  /** ADR-0011 §2: the reservation ran out; it is expired now, no link is issued. */
  "RESERVATION_EXPIRED",
  /** ADR-0011 §3: no usable link for that role, or the department has no address for it. */
  "RECIPIENT_UNAVAILABLE",
  /** ADR-0011 §6: five renewals per reservation and role. */
  "RESEND_LIMIT_REACHED",
  /** AC18.8: the backup approver must be a different address. */
  "BACKUP_SAME_AS_PRIMARY",
  /** ADR-0012 §7: only a disabled account can be re-enabled. */
  "USER_ACTIVE",
  /** ADR-0012 §8: only an archived department can be restored. */
  "DEPARTMENT_ACTIVE",
  /** ADR-0013 §7: the retention job marked the file; the preview is gone for good (410). */
  "FILE_PURGED",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** `documentId` names the live holder of a DUPLICATE_FILE (409), so the UI can open it. */
export const apiErrorBodySchema = z.object({
  error: z.enum(API_ERROR_CODES),
  documentId: z.uuid().optional(),
});

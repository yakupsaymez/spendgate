import type { DocumentStatus } from "../contracts/documents";

/** ADR-0011 §6: renewals per reservation and role, counted from the database. */
export const RESEND_LIMIT = 5;

type ResendState = {
  documentStatus: DocumentStatus;
  reservationActive: boolean;
  expiresAt: Date;
  /** The role's still-usable token on this reservation, if any. */
  hasUsableToken: boolean;
  /** Every token ever issued to this role on this reservation (the original counts as one). */
  issuedForRole: number;
  /** The department's current address for the role; null when the role has none. */
  recipient: string | null;
};

export type ResendVerdict =
  | "OK"
  | "NOT_RESERVED"
  | "EXPIRED"
  | "RECIPIENT_UNAVAILABLE"
  | "RESEND_LIMIT_REACHED";

/**
 * ADR-0011 §2–§6, read under the E3 locks. Order matters: a stale reservation expires (A3) before
 * anything else is said about it, so the operator never renews a link that cannot decide.
 */
export function decideResend(s: ResendState, now: Date): ResendVerdict {
  if (s.documentStatus !== "RESERVED" || !s.reservationActive) return "NOT_RESERVED";
  if (now.getTime() >= s.expiresAt.getTime()) return "EXPIRED";
  if (!s.hasUsableToken || s.recipient === null) return "RECIPIENT_UNAVAILABLE";
  if (s.issuedForRole - 1 >= RESEND_LIMIT) return "RESEND_LIMIT_REACHED";
  return "OK";
}

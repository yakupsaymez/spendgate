import { PERIOD_PATTERN } from "../contracts/budget";
import type { DocumentStatus } from "../contracts/documents";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const APPROVAL_TTL_MS = 72 * 60 * 60 * 1000;

/** E1: the envelope month of a calendar date (`YYYY-MM-DD`); no Date/UTC conversion. */
export function periodOf(invoiceDate: string): string {
  const period = invoiceDate.slice(0, 7);
  if (!ISO_DATE.test(invoiceDate) || !PERIOD_PATTERN.test(period)) {
    throw new Error(`invalid invoice date: ${invoiceDate}`);
  }
  return period;
}

/** M1/ADR-0002 §1: SQL aggregates may arrive as strings; only safe integers become money. */
export function toSafeMinor(value: unknown): number {
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n)) {
    throw new Error(`not a safe integer minor amount: ${String(value)}`);
  }
  return n;
}

/** E2 inputs, all read under the envelope row lock. */
type Balance = { limitMinor: number; reservedMinor: number; ledgerMinor: number };

export function availableOf(b: Balance): number {
  return b.limitMinor - b.reservedMinor - b.ledgerMinor;
}

/** E4: no overdraft path. */
export function checkReserve(b: Balance, amountMinor: number): "INSUFFICIENT_BUDGET" | null {
  return availableOf(b) >= amountMinor ? null : "INSUFFICIENT_BUDGET";
}

/** E5: the limit cannot drop below what is already committed. */
export function checkLimitChange(
  b: Balance,
  newLimitMinor: number,
): "LIMIT_BELOW_COMMITTED" | null {
  return newLimitMinor >= b.reservedMinor + b.ledgerMinor ? null : "LIMIT_BELOW_COMMITTED";
}

/** State table row 9. Row 15 (EXPIRED → SUBMIT) arrives with Slice 5. */
export function canSubmit(doc: { status: DocumentStatus }): boolean {
  return doc.status === "EXTRACTED";
}

/** A1: calendar-time expiry (epoch ms), 72 hours after submission. */
export function approvalExpiresAt(submittedAt: Date): number {
  return submittedAt.getTime() + APPROVAL_TTL_MS;
}

type TokenState = {
  consumedAt: Date | null;
  expiresAt: Date;
  reservationActive: boolean;
  documentStatus: DocumentStatus;
};

/** Rows 12–13 guard (A1, A3). Every non-OK outcome maps to 410 and decides nothing. */
export function decideApproval(t: TokenState, now: Date): "OK" | "CONSUMED" | "EXPIRED" {
  if (t.consumedAt !== null || !t.reservationActive || t.documentStatus !== "RESERVED") {
    return "CONSUMED";
  }
  return now.getTime() < t.expiresAt.getTime() ? "OK" : "EXPIRED";
}

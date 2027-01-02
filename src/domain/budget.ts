import { PERIOD_PATTERN } from "../contracts/budget";
import type { PrecheckKind } from "../contracts/desk";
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
export type Balance = { limitMinor: number; reservedMinor: number; ledgerMinor: number };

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

const istanbulMonth = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
});

/** The Europe/Istanbul month of `now` as `YYYY-MM`. */
export function istanbulPeriod(now: Date): string {
  const parts = istanbulMonth.formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}`;
}

/** A5: whether the `YYYY-MM` period lies wholly before the Europe/Istanbul month of `now`. */
export function periodEnded(period: string, now: Date): boolean {
  return period < istanbulPeriod(now);
}

/**
 * AC10.3: a period closes only once, only after its Istanbul month has ended (A5), and only when
 * nothing is held (`reserved = 0`). Read under the envelope lock, so it serializes with SUBMIT.
 */
export function checkClose(
  b: Balance,
  closedAt: Date | null,
  period: string,
  now: Date,
): "PERIOD_CLOSED" | "PERIOD_NOT_ENDED" | "OPEN_RESERVATIONS_EXIST" | null {
  if (closedAt !== null) return "PERIOD_CLOSED";
  if (!periodEnded(period, now)) return "PERIOD_NOT_ENDED";
  return b.reservedMinor > 0 ? "OPEN_RESERVATIONS_EXIST" : null;
}

/** AC10.4: a closed period takes no SUBMIT and no limit change; REVERSE is not guarded here. */
export function checkOpen(env: { closedAt: Date | null }): "PERIOD_CLOSED" | null {
  return env.closedAt === null ? null : "PERIOD_CLOSED";
}

/** State table rows 9 and 15. */
export function canSubmit(doc: { status: DocumentStatus }): boolean {
  return doc.status === "EXTRACTED" || doc.status === "EXPIRED";
}

/** Where a pre-submit budget preview is meaningful: exactly the submittable statuses. */
export function precheckApplies(status: DocumentStatus): boolean {
  return canSubmit({ status });
}

type Precheck = {
  kind: PrecheckKind;
  limitMinor: number | null;
  reservedMinor: number | null;
  ledgerMinor: number | null;
  availableMinor: number | null;
  shortMinor: number | null;
};

/**
 * Informational E2/E4 preview read without a lock; SUBMIT recomputes under `FOR UPDATE` and may
 * still answer 409. `null` balance = no envelope for the document's department and month (E1).
 */
export function precheck(b: Balance | null, amountMinor: number, closed = false): Precheck {
  if (b === null) {
    return {
      kind: "NO_ENVELOPE",
      limitMinor: null,
      reservedMinor: null,
      ledgerMinor: null,
      availableMinor: null,
      shortMinor: null,
    };
  }
  const availableMinor = availableOf(b);
  // AC10.4: a closed period refuses SUBMIT whatever the balance; the preview says so first.
  const short = !closed && checkReserve(b, amountMinor) !== null;
  return {
    kind: closed ? "PERIOD_CLOSED" : short ? "SHORT" : "OK",
    limitMinor: b.limitMinor,
    reservedMinor: b.reservedMinor,
    ledgerMinor: b.ledgerMinor,
    availableMinor,
    shortMinor: short ? amountMinor - availableMinor : null,
  };
}

type SubmitBlockInput = {
  departmentArchived: boolean;
  /** The envelope of the document's department and month; null when there is none (E1). */
  envelope: (Balance & { closedAt: Date | null }) | null;
  amountMinor: number;
};

/**
 * AC34.1: why SUBMIT would refuse a submittable document, in SUBMIT's own order (archive,
 * envelope, closed period, balance); null when nothing does. Informational, like `precheck`.
 */
export function submitBlock({ departmentArchived, envelope, amountMinor }: SubmitBlockInput) {
  if (departmentArchived) return { reason: "DEPARTMENT_ARCHIVED" as const, shortMinor: null };
  const check = precheck(envelope, amountMinor, envelope !== null && envelope.closedAt !== null);
  return check.kind === "OK" ? null : { reason: check.kind, shortMinor: check.shortMinor };
}

/** State table row 17; the reason (L4) and the role are checked at the boundary. */
export function canReverse(doc: { status: DocumentStatus }): boolean {
  return doc.status === "POSTED";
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

/** Row 14 guard (A3, A4): only a still-live, undecided reservation past its deadline expires. */
export function canExpire(t: TokenState, now: Date): boolean {
  return decideApproval(t, now) === "EXPIRED";
}

import type { Role } from "../api";
import type { AuditEvent } from "../i18n/contract-types";
import type { Dictionary } from "../i18n/dictionary";
import type { Lang } from "../i18n/lang";
import { formatMinor, formatQuantityMilli, formatVatRate } from "./money";
import { formatCalendarDate } from "./time";

type LineColumn = keyof Dictionary["labels"]["lineColumns"];
type TopField = Exclude<keyof Dictionary["labels"]["fields"], "line">;

const MONEY = new Set([
  "netMinor",
  "vatMinor",
  "grossMinor",
  "unitPriceMinor",
  "discountMinor",
  "documentDiscountMinor",
  "withheldVatMinor",
  "payableMinor",
]);

/** "lines.1.vatMinor" → "Satır 2, KDV"; a top-level field gets its own label. */
export function fieldLabel(path: string, t: Dictionary): string {
  const m = /^lines\.(\d+)\.(\w+)$/.exec(path);
  if (m) {
    const column = m[2] as LineColumn;
    return t.labels.fields.line(Number(m[1]) + 1, t.labels.lineColumns[column] ?? column);
  }
  return t.labels.fields[path as TopField] ?? path;
}

/** Audit values are raw contract values; show them the way the field is shown everywhere else. */
export function fieldValue(
  path: string,
  value: unknown,
  lang: Lang,
  departmentName: (id: string) => string | undefined,
): string {
  if (value === null || value === undefined) return "—";
  const leaf = path.split(".").at(-1) ?? path;
  if (typeof value === "number" && Number.isSafeInteger(value)) {
    if (MONEY.has(leaf)) return formatMinor(value, lang);
    if (leaf === "quantityMilli") return formatQuantityMilli(value, lang);
    if (leaf === "vatRate") return formatVatRate(value, lang);
  }
  if (typeof value === "string") {
    if (leaf === "invoiceDate") return formatCalendarDate(value, lang);
    if (leaf === "departmentId") return departmentName(value) ?? "—";
    return value;
  }
  return String(value);
}

type Actor = "SYSTEM" | Role | "APPROVER";

/** PRODUCT §4 actor column: who performs each audited step. */
export function actorOf(event: AuditEvent, actorId: string | null): Actor {
  switch (event) {
    case "EXTRACTED":
    case "QUARANTINED":
      return actorId ? "OPERATOR" : "SYSTEM";
    case "FIELD_CORRECTED":
    case "DISCARDED":
    case "SUBMITTED":
    case "APPROVAL_RESENT":
      return "OPERATOR";
    case "APPROVED":
    case "REJECTED":
      return "APPROVER";
    case "EXPIRED":
    case "FILE_PURGE_MARKED":
      return "SYSTEM";
    case "REVERSED":
      return "FINANCE";
  }
}

export type Correction = { field: string; before: unknown; after: unknown };

/** Q1: FIELD_CORRECTED audit rows carry `{field, value}` before and after. */
export function correctionsOfAudit(
  audit: readonly { event: AuditEvent; before: unknown; after: unknown }[],
): Correction[] {
  const pick = (v: unknown) => (v ?? {}) as { field?: unknown; value?: unknown };
  return audit
    .filter((row) => row.event === "FIELD_CORRECTED")
    .map((row) => ({
      field: String(pick(row.before).field ?? pick(row.after).field ?? ""),
      before: pick(row.before).value ?? null,
      after: pick(row.after).value ?? null,
    }));
}

/**
 * Q1/Q2 ink: the first reading of every corrected field. Returns the display text of that reading
 * for `path`, or `null` when the field was never corrected or was corrected back to it.
 */
export function originalReading(corrections: readonly Correction[]) {
  const first = new Map<string, unknown>();
  for (const c of corrections) if (!first.has(c.field)) first.set(c.field, c.before);
  return (path: string, current: unknown, show: (path: string, value: unknown) => string) => {
    if (!first.has(path)) return null;
    const was = first.get(path);
    return JSON.stringify(was) === JSON.stringify(current) ? null : show(path, was);
  };
}

import type { DeskRow } from "../../../contracts/desk";
import type { DocumentStatus, QuarantineReason } from "../../../contracts/documents";
import { canCorrect } from "../../../domain/document";

export const TAB_KEYS = ["mine", "approval", "reading", "closed", "all"] as const;
export type TabKey = (typeof TAB_KEYS)[number];

const BUCKET: Partial<Record<DocumentStatus, TabKey>> = {
  QUARANTINED: "mine",
  EXTRACTED: "mine",
  EXPIRED: "mine",
  RESERVED: "approval",
  UPLOADED: "reading",
};

/** Which tab a status lives in; everything decided or discarded is "closed". */
export const bucketOf = (status: DocumentStatus): Exclude<TabKey, "all"> =>
  (BUCKET[status] ?? "closed") as Exclude<TabKey, "all">;

export type GroupKey = QuarantineReason | Exclude<DocumentStatus, "QUARANTINED">;

/** DESIGN §6.5: fixable quarantine first, then dead quarantine, then work by urgency, then closed. */
const GROUP_ORDER: readonly GroupKey[] = [
  "DUPLICATE_CONFLICT",
  "ARITHMETIC_MISMATCH",
  "PARSE_FAILED",
  "SIGNATURE_INVALID",
  "UNSUPPORTED_CONTENT",
  "EXTRACTED",
  "EXPIRED",
  "RESERVED",
  "UPLOADED",
  "POSTED",
  "REVERSED",
  "REJECTED",
  "DISCARDED",
];

const groupOf = (row: Pick<DeskRow, "status" | "quarantineReason">): GroupKey =>
  row.status === "QUARANTINED" ? (row.quarantineReason ?? "PARSE_FAILED") : row.status;

const newestFirst = (a: DeskRow, b: DeskRow) =>
  (b.invoiceDate ?? "").localeCompare(a.invoiceDate ?? "") ||
  b.createdAt.localeCompare(a.createdAt) ||
  a.id.localeCompare(b.id);

/** Work order: group, then the nearest approval deadline, otherwise the newest invoice. */
export function sortRows(rows: readonly DeskRow[]): DeskRow[] {
  return [...rows].sort((a, b) => {
    const g = GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b));
    if (g !== 0) return g;
    if (a.status === "RESERVED" && a.expiresAt && b.expiresAt) {
      const d = a.expiresAt.localeCompare(b.expiresAt);
      if (d !== 0) return d;
    }
    return newestFirst(a, b);
  });
}

/** `undelivered`: only documents with an approval email that was not delivered (AC18.1). */
export type Filter = { tab: TabKey; period: string | null; undelivered?: boolean };

export const isUndelivered = (r: Pick<DeskRow, "deliveryFailures">) =>
  r.deliveryFailures.length > 0;

/** Rows of one tab and period, in work order. A period filter hides documents with no date. */
export function visibleRows(all: readonly DeskRow[], f: Filter): DeskRow[] {
  return sortRows(
    all.filter(
      (r) =>
        (f.tab === "all" || bucketOf(r.status) === f.tab) &&
        (f.period === null || r.period === f.period) &&
        (!f.undelivered || isUndelivered(r)),
    ),
  );
}

export const tabCount = (all: readonly DeskRow[], tab: TabKey, period: string | null) =>
  all.filter(
    (r) =>
      (tab === "all" || bucketOf(r.status) === tab) && (period === null || r.period === period),
  ).length;

export const periodsOf = (all: readonly DeskRow[]): string[] =>
  [...new Set(all.map((r) => r.period).filter((p): p is string => p !== null))].sort();

/** Shift+D: all periods → first → … → last → all periods. */
export function nextPeriod(periods: readonly string[], current: string | null): string | null {
  const cycle: (string | null)[] = [null, ...periods];
  return cycle[(cycle.indexOf(current) + 1) % cycle.length] ?? null;
}

export type Group = { key: GroupKey; rows: DeskRow[] };

/** One heading per group key, whatever order the rows arrive in (no repeated headings). */
export function groupRows(sorted: readonly DeskRow[]): Group[] {
  const groups = new Map<GroupKey, DeskRow[]>();
  for (const r of sorted) {
    const k = groupOf(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups].map(([key, rows]) => ({ key, rows }));
}

/** N: the first document a person can correct, across every tab and period. */
export const nextJob = (all: readonly DeskRow[]): DeskRow | undefined =>
  sortRows(all).find((r) => canCorrect(r));

export type Reason =
  | { kind: "stop"; stop: "NO_ENVELOPE" | "PERIOD_CLOSED" }
  | { kind: "stop"; stop: "SHORT"; shortMinor: number }
  | { kind: "check"; check: NonNullable<DeskRow["failingCheck"]> }
  | { kind: "duplicate"; invoiceNo: string | null; holderDate: string | null }
  | { kind: "parse" }
  | { kind: "signature" }
  | { kind: "unsupported" }
  | { kind: "reading" }
  | { kind: "after"; afterMinor: number }
  | { kind: "undelivered" }
  | { kind: "left"; hours: number; minutes: number; urgent: boolean }
  | { kind: "toLedger"; amountMinor: number | null }
  | { kind: "reversal"; amountMinor: number | null }
  | { kind: "released" }
  | { kind: "noEffect" };

type StopReason = Extract<Reason, { kind: "stop" }>;

/** §8f: the pre-check outcomes that block SUBMIT (no envelope, short budget, closed period). */
export function stopOf(row: Pick<DeskRow, "precheck">): StopReason | null {
  const p = row.precheck;
  if (p?.kind === "NO_ENVELOPE" || p?.kind === "PERIOD_CLOSED")
    return { kind: "stop", stop: p.kind };
  if (p?.kind === "SHORT") return { kind: "stop", stop: "SHORT", shortMinor: p.shortMinor ?? 0 };
  return null;
}

const URGENT_MS = 6 * 60 * 60 * 1000;

/**
 * DESIGN §6.6 reason priority: a blocking stop (red) → the gate or budget preview → the time left
 * → a status phrase. `now` is passed in; the server alone decides expiry (A3).
 */
export function reasonOf(row: DeskRow, now: Date): Reason {
  const stop = stopOf(row);
  if (stop) return stop;
  const p = row.precheck;
  if (row.status === "QUARANTINED") {
    if (row.quarantineReason === "PARSE_FAILED") return { kind: "parse" };
    if (row.quarantineReason === "SIGNATURE_INVALID") return { kind: "signature" };
    if (row.quarantineReason === "UNSUPPORTED_CONTENT") return { kind: "unsupported" };
    if (row.quarantineReason === "DUPLICATE_CONFLICT") {
      return {
        kind: "duplicate",
        invoiceNo: row.invoiceNo,
        holderDate: row.duplicateOf?.invoiceDate ?? null,
      };
    }
    if (row.failingCheck) return { kind: "check", check: row.failingCheck };
  }
  if (p?.kind === "OK" && p.availableMinor !== null && row.netMinor !== null) {
    return { kind: "after", afterMinor: p.availableMinor - row.netMinor };
  }
  // ADR-0011 §1: an undelivered approval email outranks the time left (the approver cannot act).
  if (row.status === "RESERVED" && isUndelivered(row)) return { kind: "undelivered" };
  if (row.status === "RESERVED" && row.expiresAt) {
    const ms = Math.max(0, new Date(row.expiresAt).getTime() - now.getTime());
    const minutes = Math.floor(ms / 60_000);
    return {
      kind: "left",
      hours: Math.floor(minutes / 60),
      minutes: minutes % 60,
      urgent: ms < URGENT_MS,
    };
  }
  if (row.status === "UPLOADED") return { kind: "reading" };
  if (row.status === "POSTED") return { kind: "toLedger", amountMinor: row.netMinor };
  if (row.status === "REVERSED") {
    return { kind: "reversal", amountMinor: row.netMinor === null ? null : -row.netMinor };
  }
  if (row.status === "REJECTED") return { kind: "released" };
  return { kind: "noEffect" };
}

/** j/k: the neighbour in the visible list, clamped at both ends; the first row when none is chosen. */
export function moveSelection(
  ids: readonly string[],
  sel: string | null,
  dir: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const i = sel === null ? -1 : ids.indexOf(sel);
  if (i < 0) return ids[0] ?? null;
  return ids[Math.max(0, Math.min(ids.length - 1, i + dir))] ?? null;
}

/**
 * DESIGN §7.7: after the list changed, keep the selection if it is still listed; otherwise take
 * the row that slid into its old place (`at`), or the one above when it was the last.
 */
export function settleSelection(
  ids: readonly string[],
  sel: string | null,
  at: number,
): string | null {
  if (sel !== null && ids.includes(sel)) return sel;
  if (ids.length === 0) return null;
  return ids[Math.max(0, Math.min(at, ids.length - 1))] ?? null;
}

/**
 * Slice 29, the Desk's model: which section and group a document is in, its place there, the next
 * job and whether it can be submitted. Pure; `now` and the list's staleness are passed in.
 */
import type { DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import { canSubmit } from "../../../domain/budget";

/** Screen order: Sizde, then Başkasında, then Kapandı. */
const SIZDE = [
  "undelivered",
  "expired",
  "quarantine",
  "uncorrectable",
  "gatePassed",
  "unsubmittable",
] as const;
const GROUP_ORDER = [...SIZDE, "pending", "posted", "reversed", "rejected", "discarded"] as const;
export type GroupKey = (typeof GROUP_ORDER)[number];
type Group = { key: GroupKey; rows: DeskRow[] };

type Block =
  | { kind: "ARCHIVED" }
  | { kind: "PERIOD_CLOSED" }
  | { kind: "NO_ENVELOPE" }
  | { kind: "SHORT"; shortMinor: number };

/** AC29.4: the first of the four reasons the server would refuse the money, in this priority. */
export function blockOf(row: Pick<DeskRow, "departmentArchived" | "precheck">): Block | null {
  // The pre-check does not look at the archive, so it comes from the row.
  if (row.departmentArchived) return { kind: "ARCHIVED" };
  const p = row.precheck;
  if (p?.kind === "PERIOD_CLOSED" || p?.kind === "NO_ENVELOPE") return { kind: p.kind };
  if (p?.kind === "SHORT") return { kind: "SHORT", shortMinor: p.shortMinor ?? 0 };
  return null;
}

type SubmitState =
  | { kind: "none" }
  | { kind: "stopped"; block: Block | { kind: "OFFLINE" } }
  | { kind: "ready" };

/**
 * The one answer to "can this be submitted" (row, S key, palette, full screen). `stale` says the
 * list's last refresh failed; `status` is the open document's fresher status.
 */
export function submitStateOf(
  row: Pick<DeskRow, "status" | "netMinor" | "departmentArchived" | "precheck">,
  { stale, status = row.status }: { stale: boolean; status?: DocumentStatus },
): SubmitState {
  if (!canSubmit({ status }) || row.netMinor === null) return { kind: "none" };
  const block = blockOf(row) ?? (stale ? { kind: "OFFLINE" as const } : null);
  return block ? { kind: "stopped", block } : { kind: "ready" };
}

const RELEASED: readonly DocumentStatus[] = ["REJECTED", "DISCARDED", "REVERSED"];

/** Only what a person can still fix by hand is "Karantina" (a PDF or an image, never an XML). */
function fixable(row: DeskRow): boolean {
  if (row.source === "EINVOICE_XML") return false;
  if (row.quarantineReason === "ARITHMETIC_MISMATCH") return true;
  if (row.quarantineReason !== "DUPLICATE_CONFLICT") return false;
  const held = row.registeredDocument;
  // Nothing found under the key: the correction is still allowed (ADR-0026 §3).
  return held === null || (held.key === "D1" && !RELEASED.includes(held.status));
}

function groupOf(row: DeskRow): GroupKey {
  switch (row.status) {
    case "RESERVED":
      return row.deliveryFailures.length > 0 ? "undelivered" : "pending";
    case "EXPIRED":
      return row.departmentArchived ? "unsubmittable" : "expired";
    case "EXTRACTED":
      return blockOf(row) ? "unsubmittable" : "gatePassed";
    case "QUARANTINED":
      return fixable(row) ? "quarantine" : "uncorrectable";
    // Never stored today; should one arrive it is listed, not dropped.
    case "UPLOADED":
      return "unsubmittable";
    case "POSTED":
      return "posted";
    case "REVERSED":
      return "reversed";
    case "REJECTED":
      return "rejected";
    case "DISCARDED":
      return "discarded";
  }
}

/** Ascending text order with the missing value last. */
const ascending = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b);
const descending = (a: string | null, b: string | null) =>
  a === null || b === null ? ascending(a, b) : b.localeCompare(a);

/** The most urgent first: by deadline while one runs, by closing once closed, else by upload. */
function order(key: GroupKey): (a: DeskRow, b: DeskRow) => number {
  return (a, b) => {
    const first =
      key === "undelivered" || key === "pending"
        ? ascending(a.expiresAt, b.expiresAt)
        : descending(a.closing?.closedAt ?? null, b.closing?.closedAt ?? null);
    return first || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  };
}

/** The non-empty groups in screen order; every row is in exactly one. */
export function deskGroups(rows: readonly DeskRow[]): Group[] {
  const byKey = new Map<GroupKey, DeskRow[]>();
  for (const row of rows) {
    const key = groupOf(row);
    const found = byKey.get(key);
    if (found) found.push(row);
    else byKey.set(key, [row]);
  }
  return GROUP_ORDER.flatMap((key) => {
    const found = byKey.get(key);
    return found ? [{ key, rows: found.sort(order(key)) }] : [];
  });
}

const isSizde = (key: GroupKey) => (SIZDE as readonly GroupKey[]).includes(key);

/** Rule 12: only the most urgent group of the operator's own work comes open. */
export const firstOpenGroup = (groups: readonly Group[]): GroupKey | null =>
  groups.find((g) => isSizde(g.key))?.key ?? null;

const URGENT_MS = 12 * 60 * 60 * 1000;

/** AC29.1: under 12 hours left, a pending document shows even while its group is closed. */
export const isUrgent = (row: Pick<DeskRow, "expiresAt">, now: Date) =>
  row.expiresAt !== null && new Date(row.expiresAt).getTime() - now.getTime() < URGENT_MS;

/**
 * N: the operator's next document after `current` in screen order, wrapping. What cannot be
 * submitted is skipped, a blocked expired one too. The caller passes the rows of the period shown.
 */
export function nextJob(rows: readonly DeskRow[], current: string | null): DeskRow | undefined {
  const jobs = deskGroups(rows)
    .filter((g) => isSizde(g.key) && g.key !== "unsubmittable")
    .flatMap((g) => g.rows)
    .filter((r) => r.status !== "EXPIRED" || blockOf(r) === null);
  return jobs[(jobs.findIndex((r) => r.id === current) + 1) % jobs.length];
}

/** Slice 29: what the Desk shows of the closed documents, and what a month hides. Pure. */
import { CLOSED_STATUSES, type DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import { formatInstant } from "../../format/time";

/** Bugün / Bu hafta / Bu ay, the narrowest first. */
export const CLOSED_RANGES = ["today", "week", "month"] as const;
export type ClosedRange = (typeof CLOSED_RANGES)[number];

export type Closable = Pick<DeskRow, "status" | "closing">;

const isClosed = (status: DocumentStatus) =>
  (CLOSED_STATUSES as readonly DocumentStatus[]).includes(status);

/** The Istanbul calendar day of an instant, "YYYY-MM-DD" (the English form of it). */
const dayOf = (instant: string | Date) => formatInstant(instant, "en").slice(0, 10);

/** The Monday of that day's week; plain calendar arithmetic in UTC. */
function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

/** AC29.2: closed inside the range. Open work, or a closing with no written time, never is. */
export function inRange(row: Closable, range: ClosedRange, now: Date): boolean {
  const closedAt = row.closing?.closedAt;
  if (!isClosed(row.status) || !closedAt) return false;
  const today = dayOf(now);
  const from =
    range === "today" ? today : range === "week" ? mondayOf(today) : `${today.slice(0, 7)}-01`;
  return dayOf(closedAt) >= from;
}

/**
 * What the list, the palette and every count see: all open work, and the closed documents of this
 * week or this month. An older one opens by its id only (ADR-0026 §2).
 */
export const shownRows = <T extends Closable>(rows: readonly T[], now: Date): T[] =>
  rows.filter((r) => !isClosed(r.status) || inRange(r, "week", now) || inRange(r, "month", now));

/** What the groups are drawn from: Kapandı holds only the chosen range. */
export const inClosedRange = <T extends Closable>(
  rows: readonly T[],
  range: ClosedRange,
  now: Date,
): T[] => rows.filter((r) => !isClosed(r.status) || inRange(r, range, now));

/**
 * Rule 27: the narrowest range that shows the document, unless the selected one already does. The
 * week and the month do not contain one another around the first of a month.
 */
export function widenedRange(row: Closable, selected: ClosedRange, now: Date): ClosedRange {
  if (inRange(row, selected, now)) return selected;
  return CLOSED_RANGES.find((range) => inRange(row, range, now)) ?? selected;
}

/**
 * AC29.11: a month is closed only when every budget of it is closed. A department that never got a
 * budget has no envelope and so does not count; a month without any budget is not closed.
 */
export function monthClosure(
  envelopes: readonly { period: string; closedAt: string | null }[],
  period: string,
): "closed" | "partly" | "open" {
  const own = envelopes.filter((e) => e.period === period);
  const closed = own.filter((e) => e.closedAt !== null).length;
  if (closed === 0) return "open";
  return closed === own.length ? "closed" : "partly";
}

/** AC29.3: open documents with no readable date, which a chosen month cannot show. */
export const undatedOpenCount = (
  rows: readonly Pick<DeskRow, "status" | "period">[],
  period: string | null,
): number =>
  period === null ? 0 : rows.filter((r) => r.period === null && !isClosed(r.status)).length;

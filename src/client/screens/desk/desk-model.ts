/** What is left of the old desk model: moving the selection, the period cycle and the stop. */
import type { DeskRow } from "../../../contracts/desk";

export const periodsOf = (all: readonly DeskRow[]): string[] =>
  [...new Set(all.map((r) => r.period).filter((p): p is string => p !== null))].sort();

/** Shift+D walks the picker's order: all periods → the newest month → … → all periods. */
export function nextPeriod(periods: readonly string[], current: string | null): string | null {
  const cycle: (string | null)[] = [null, ...[...periods].reverse()];
  return cycle[(cycle.indexOf(current) + 1) % cycle.length] ?? null;
}

export type StopReason =
  | { kind: "stop"; stop: "NO_ENVELOPE" | "PERIOD_CLOSED" }
  | { kind: "stop"; stop: "SHORT"; shortMinor: number };

/** §8f: the pre-check outcomes that block SUBMIT (no envelope, short budget, closed period). */
export function stopOf(row: Pick<DeskRow, "precheck">): StopReason | null {
  const p = row.precheck;
  if (p?.kind === "NO_ENVELOPE" || p?.kind === "PERIOD_CLOSED")
    return { kind: "stop", stop: p.kind };
  if (p?.kind === "SHORT") return { kind: "stop", stop: "SHORT", shortMinor: p.shortMinor ?? 0 };
  return null;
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

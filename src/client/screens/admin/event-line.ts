import {
  ADMIN_EVENTS,
  type AdminEvent,
  type AdminEventRow,
  type AdminSubjectKind,
  type DepartmentSnapshot,
  type UserSnapshot,
} from "../../../contracts/admin";
import type { Dictionary } from "../../i18n/dictionary";

/** Every field either snapshot can carry; the contract's parse drops any other. */
type Field = keyof UserSnapshot | keyof DepartmentSnapshot;
type Snap = Partial<Record<Field, unknown>>;

/** The events a subject kind can have; all of them when no kind is chosen. */
export const eventsOf = (kind: AdminSubjectKind | undefined): readonly AdminEvent[] =>
  kind ? ADMIN_EVENTS.filter((e) => e.startsWith(`${kind}_`)) : ADMIN_EVENTS;

const shown = (key: Field, value: unknown, t: Dictionary) => {
  if (value === null) return t.admin.events.none;
  return key === "role" ? t.common.roles[value as "OPERATOR" | "FINANCE"] : String(value);
};

/** A snapshot field the labels do not have stops the compile here (#98). */
export const fieldLabel = (key: Field, t: Dictionary): string => t.admin.events.fields[key];

/**
 * What the event's own name does not already say (ADR-0012 §9): the role or the approvers a new
 * subject got, or what an update changed. Every other event's name says it all.
 */
function detailOf(row: AdminEventRow, t: Dictionary): string | null {
  const after = (row.after ?? {}) as Snap;
  if (row.event === "USER_CREATED" || row.event === "DEPARTMENT_CREATED") {
    const keys: Field[] =
      row.event === "USER_CREATED" ? ["role"] : ["approverEmail", "backupApproverEmail"];
    return keys
      .filter((k) => after[k] !== null)
      .map((k) => `${fieldLabel(k, t)}: ${shown(k, after[k], t)}`)
      .join("; ");
  }
  if (row.event !== "DEPARTMENT_UPDATED") return null;
  const before = (row.before ?? {}) as Snap;
  const changed = (Object.keys(after) as Field[]).filter((k) => before[k] !== after[k]);
  if (changed.length === 0) return t.admin.events.unchanged;
  return changed
    .map((k) => {
      const change = t.admin.events.change(shown(k, before[k], t), shown(k, after[k], t));
      return `${fieldLabel(k, t)}: ${change}`;
    })
    .join("; ");
}

/** The second line of an event: the detail, then who did it (AC37.4). */
export function eventLine(row: AdminEventRow, t: Dictionary): string {
  const actor = row.actorEmail ?? t.admin.events.system;
  const detail = detailOf(row, t);
  return detail ? `${detail} · ${actor}` : actor;
}

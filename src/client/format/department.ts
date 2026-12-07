import type { Dictionary } from "../i18n/dictionary";

/** AC8.4: an archived department stays named everywhere, marked in grey words, never in red. */
export const departmentLabel = (t: Dictionary, name: string, archived: boolean): string =>
  archived ? t.admin.archivedName(name) : name;

/**
 * Departments a new document or envelope may go into: active ones only. `keep` is the value a
 * form already holds (a quarantined document's archived department) so its <select> never breaks.
 */
export function selectableDepartments<D extends { id: string; archivedAt: string | null }>(
  all: readonly D[] | undefined,
  keep?: string,
): D[] {
  return (all ?? []).filter((d) => d.archivedAt === null || d.id === keep);
}

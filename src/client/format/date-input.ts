import type { Lang } from "../i18n/lang";

/**
 * E1: `invoice_date` decides which envelope month is charged, so it is typed in one unambiguous
 * form per language (TR gg.aa.yyyy, EN ISO yyyy-mm-dd) instead of the browser's date widget,
 * whose order follows the browser locale, not the app language.
 */
const PATTERN: Record<Lang, RegExp> = {
  tr: /^(?<d>\d{2})\.(?<m>\d{2})\.(?<y>\d{4})$/,
  en: /^(?<y>\d{4})-(?<m>\d{2})-(?<d>\d{2})$/,
};

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Locale text → contract "YYYY-MM-DD", `null` for anything that is not a real calendar day. */
export function parseDateInput(text: string, lang: Lang): string | null {
  const g = PATTERN[lang].exec(text.trim())?.groups;
  if (!g) return null;
  const [y, m, d] = [Number(g.y), Number(g.m), Number(g.d)];
  if (m < 1 || m > 12 || d < 1 || d > daysIn(y, m)) return null;
  return `${g.y}-${g.m}-${g.d}`;
}

/** Contract "YYYY-MM-DD" → the editable text of the active language; pure string work. */
export function formatDateInput(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split("-");
  return lang === "tr" ? `${d}.${m}.${y}` : iso;
}

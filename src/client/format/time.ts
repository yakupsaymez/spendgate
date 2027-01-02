import type { Lang } from "../i18n/lang";

const ISTANBUL = "Europe/Istanbul";
const LOCALE: Record<Lang, string> = { tr: "tr-TR", en: "en-GB" };

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: ISTANBUL,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Day/month/year in the language's order: TR `gg.aa.yyyy`, EN `yyyy-mm-dd` (DESIGN §6.12). */
const ymd = (y: string, m: string, d: string, lang: Lang) =>
  lang === "tr" ? `${d}.${m}.${y}` : `${y}-${m}-${d}`;

function istanbulParts(instant: string | Date) {
  const p = parts.formatToParts(new Date(instant));
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    time: `${get("hour")}:${get("minute")}`,
  };
}

/** A1: instants are stored in UTC and always shown in Europe/Istanbul, never the browser zone. */
export function formatInstant(instant: string | Date, lang: Lang): string {
  const { year, month, day, time } = istanbulParts(instant);
  return `${ymd(year, month, day, lang)} ${time}`;
}

/** The Istanbul day of an instant, with its year: when an account was opened. */
export function formatDay(instant: string | Date, lang: Lang): string {
  const { year, month, day } = istanbulParts(instant);
  return ymd(year, month, day, lang);
}

/**
 * An instant on a Savak screen (docs/DESIGN.md §11.1): TR leaves this year's year out, "17.12 21:53";
 * EN always writes it. "This year" is `now`'s year in Istanbul. An invoice date is not an instant:
 * it keeps its year (`formatCalendarDate`).
 */
export function formatMoment(instant: string | Date, lang: Lang, now: Date): string {
  const { year, month, day, time } = istanbulParts(instant);
  if (lang === "tr" && year === istanbulParts(now).year) return `${day}.${month} ${time}`;
  return formatInstant(instant, lang);
}

/** "15:42" when `instant` falls on `now`'s day in Istanbul; `null` on any other day. */
export function sameDayClock(instant: string | Date, now: Date): string | null {
  const then = istanbulParts(instant);
  const today = istanbulParts(now);
  const same = then.year === today.year && then.month === today.month && then.day === today.day;
  return same ? then.time : null;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PERIOD = /^(\d{4})-(\d{2})$/;

/** A calendar value is formatted in UTC from its own parts, so no zone can shift its day. */
function utcParts(y: string, m: string, d: string): Date {
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
}

/** `invoice_date` ("2026-11-15") → "15.11.2026" / "2026-11-15"; pure text, no zone involved. */
export function formatCalendarDate(iso: string, lang: Lang): string {
  const m = DATE.exec(iso);
  return m ? ymd(m[1] ?? "", m[2] ?? "", m[3] ?? "", lang) : iso;
}

/** E1 period ("2026-11") → "Kasım 2026" / "November 2026". */
export function formatPeriod(period: string, lang: Lang): string {
  const m = PERIOD.exec(period);
  if (!m) return period;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(utcParts(m[1] ?? "", m[2] ?? "", "1"));
}

/** Month names of the active language for the E1 period picker; index 0 is January. */
export function monthNames(lang: Lang): string[] {
  const f = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "UTC", month: "long" });
  return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2000, i, 1))));
}

/** The current Istanbul month as "YYYY-MM": the default period a FINANCE user sets limits for. */
export function currentPeriod(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ISTANBUL,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}`;
}

/** Cosmetic SLA countdown; the server alone decides expiry (A3). `null` once the deadline passed. */
export function remainingUntil(
  deadline: string | Date,
  now: Date,
): { hours: number; minutes: number } | null {
  const ms = new Date(deadline).getTime() - now.getTime();
  if (ms <= 0) return null;
  const totalMinutes = Math.floor(ms / 60_000);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

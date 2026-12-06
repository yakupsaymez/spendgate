import type { Lang } from "../i18n/lang";

const ISTANBUL = "Europe/Istanbul";
const LOCALE: Record<Lang, string> = { tr: "tr-TR", en: "en-GB" };

const instantFormats = {
  tr: new Intl.DateTimeFormat(LOCALE.tr, {
    timeZone: ISTANBUL,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
  en: new Intl.DateTimeFormat(LOCALE.en, {
    timeZone: ISTANBUL,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
};

/** A1: instants are stored in UTC and always shown in Europe/Istanbul, never the browser zone. */
export function formatInstant(instant: string | Date, lang: Lang): string {
  return instantFormats[lang].format(new Date(instant));
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PERIOD = /^(\d{4})-(\d{2})$/;

/** A calendar value is formatted in UTC from its own parts, so no zone can shift its day. */
function utcParts(y: string, m: string, d: string): Date {
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
}

/** `invoice_date` ("2026-11-15") → "15 Kas 2026" / "15 Nov 2026". */
export function formatCalendarDate(iso: string, lang: Lang): string {
  const m = DATE.exec(iso);
  if (!m) return iso;
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(utcParts(m[1] ?? "", m[2] ?? "", m[3] ?? ""));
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

import type { Lang } from "../i18n/lang";

/**
 * M1 at the display boundary: integer kuruş ↔ locale text with BigInt and string operations
 * only. `amount / 100` (float money math) never happens here.
 */
const SEPARATORS: Record<Lang, { group: string; decimal: string }> = {
  tr: { group: ".", decimal: "," },
  en: { group: ",", decimal: "." },
};
const MINUS = "−";
const MAX = BigInt(Number.MAX_SAFE_INTEGER);

const group = (digits: string, sep: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

function splitMinor(minor: number): { negative: boolean; whole: string; cents: string } {
  if (!Number.isSafeInteger(minor)) throw new Error(`not a safe integer minor amount: ${minor}`);
  const value = BigInt(minor);
  const abs = value < 0n ? -value : value;
  return {
    negative: value < 0n,
    whole: (abs / 100n).toString(),
    cents: (abs % 100n).toString().padStart(2, "0"),
  };
}

/** Editable form value: "50,02" (TR) / "50.02" (EN), no currency. */
export function formatMinorPlain(minor: number, lang: Lang): string {
  const { negative, whole, cents } = splitMinor(minor);
  const { group: g, decimal } = SEPARATORS[lang];
  return `${negative ? MINUS : ""}${group(whole, g)}${decimal}${cents}`;
}

/** Sign, figures and currency unit separately, so the unit can be set apart from the figures. */
function amountParts(
  minor: number,
  lang: Lang,
): { sign: string; figures: string; unit: string; unitFirst: boolean } {
  return {
    sign: minor < 0 ? MINUS : "",
    figures: formatMinorPlain(Math.abs(minor), lang),
    unit: "₺",
    unitFirst: lang === "en",
  };
}

/** "3.500,00 ₺" (TR) / "₺3,500.00" (EN); a REVERSAL shows U+2212 in front. */
export function formatMinor(minor: number | null, lang: Lang): string {
  if (minor === null) return "—";
  const { sign, figures, unit, unitFirst } = amountParts(minor, lang);
  return unitFirst ? `${sign}${unit}${figures}` : `${sign}${figures} ${unit}`;
}

/**
 * AC29.14: an amount in the document's own currency. Lira, and a currency that was never read, is
 * written as everywhere else; another one by its code, never with ₺.
 */
export function formatAmount(minor: number | null, currency: string | null, lang: Lang): string {
  if (currency === null || currency === "TRY") return formatMinor(minor, lang);
  return minor === null ? "—" : `${formatMinorPlain(minor, lang)} ${currency}`;
}

/** "down" for what is left, "up" for what is missing: a short amount never flatters (AC29.12). */
type Rounding = "down" | "up";

const divide = (value: bigint, by: bigint, rounding: Rounding) =>
  (value + (rounding === "up" ? by - 1n : 0n)) / by;

/** Units in kuruş, largest first; `below` is the next smaller one. */
const SHORT_UNITS = [
  { size: 100_000_000_000n, below: 100_000_000n, tr: "milyar", en: "billion" },
  { size: 100_000_000n, below: 100_000n, tr: "milyon", en: "million" },
] as const;

/**
 * Rule 24, for charts and their result sentence: "653 bin", "3,5 milyon"; no currency sign. Under
 * ten thousand the amount stays whole. One decimal up to a hundred millions or billions.
 */
export function shortAmount(minor: number, lang: Lang, rounding: Rounding): string {
  const size = Math.abs(minor);
  if (size < 1_000_000) return formatMinorPlain(minor, lang);
  const value = BigInt(size);
  const sign = minor < 0 ? MINUS : "";
  // Rounding up may reach a thousand of the smaller unit: that reads as one of the larger.
  const unit = SHORT_UNITS.find(
    (u) => value >= u.size || divide(value, u.below, rounding) >= 1000n,
  );
  if (!unit) {
    const thousand = lang === "tr" ? "bin" : "thousand";
    return `${sign}${divide(value, 100_000n, rounding)} ${thousand}`;
  }
  const tenths = divide(value * 10n, unit.size, rounding);
  const figures =
    tenths >= 1000n
      ? `${divide(value, unit.size, rounding)}`
      : `${tenths / 10n}${tenths % 10n ? `${SEPARATORS[lang].decimal}${tenths % 10n}` : ""}`;
  return `${sign}${figures} ${unit[lang]}`;
}

/** A share of a budget, rounded down; something under one percent says so. `null`: no budget. */
export function shortPercent(partMinor: number, wholeMinor: number, lang: Lang): string | null {
  if (wholeMinor <= 0) return null;
  const percent = Number((BigInt(partMinor) * 100n) / BigInt(wholeMinor));
  if (percent === 0 && partMinor > 0) return lang === "tr" ? "<%1" : "<1%";
  return formatVatRate(percent, lang);
}

const escapeDot = (s: string) => s.replace(/[.]/g, "\\.");

function parseDecimal(input: string, lang: Lang, maxFraction: number): bigint | null {
  const { group: g, decimal } = SEPARATORS[lang];
  const text = input.trim();
  const pattern = new RegExp(
    `^(\\d{1,3}(?:${escapeDot(g)}\\d{3})+|\\d+)(?:${escapeDot(decimal)}(\\d{1,${maxFraction}}))?$`,
  );
  const m = pattern.exec(text);
  if (!m) return null;
  const whole = (m[1] ?? "").split(g).join("");
  const fraction = (m[2] ?? "").padEnd(maxFraction, "0");
  return BigInt(`${whole}${fraction}`);
}

/**
 * Locale text → integer kuruş, `null` when the text is not an unambiguous amount. At most two
 * decimals, so EN "1.000" is rejected instead of silently meaning 1 TL to a Turkish reader.
 */
export function parseMoney(input: string, lang: Lang): number | null {
  const minor = parseDecimal(input, lang, 2);
  return minor !== null && minor <= MAX ? Number(minor) : null;
}

/** Quantity in thousandths: 1500 → "1,5" (TR) / "1.5" (EN). */
export function formatQuantityMilli(milli: number, lang: Lang): string {
  if (!Number.isSafeInteger(milli)) throw new Error(`not a safe integer quantity: ${milli}`);
  const value = BigInt(milli);
  const { group: g, decimal } = SEPARATORS[lang];
  const whole = group((value / 1000n).toString(), g);
  const fraction = (value % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  return fraction ? `${whole}${decimal}${fraction}` : whole;
}

/** Positive quantity with up to three decimals → milli; `null` otherwise. */
export function parseQuantityMilli(input: string, lang: Lang): number | null {
  const milli = parseDecimal(input, lang, 3);
  return milli !== null && milli > 0n && milli <= MAX ? Number(milli) : null;
}

export const formatVatRate = (rate: number, lang: Lang) =>
  lang === "tr" ? `%${rate}` : `${rate}%`;

/** AC10.1: a withholding ratio in tenths reads "5/10"; none reads "—". */
export const formatWithholding = (tenths: number) => (tenths === 0 ? "—" : `${tenths}/10`);

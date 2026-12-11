// ADR-0010 §6, §8, §9, §11: e-Fatura allow-lists and untrusted text bounds. Pure: the shell
// reads the XML and hands over raw strings; nothing here knows about XML.
import {
  EINVOICE_CODE_MAX,
  SUPPLIER_NAME_MAX,
  SUPPORTED_VAT_RATES,
  SUPPORTED_WITHHOLDING_TENTHS,
} from "../contracts/documents";
import { parseDecimalText } from "./decimal-text";

/** ADR-0010 §11: UNSUPPORTED_CONTENT causes, in the fixed order the audit lists them. */
export const UNSUPPORTED_CAUSES = [
  "TYPE",
  "PROFILE",
  "CURRENCY",
  "TAX_TYPE",
  "VAT_RATE",
  "WITHHOLDING_AMBIGUOUS",
  "WITHHOLDING_INCONSISTENT",
  "CHARGE",
  "PRECISION_UNSUPPORTED",
  "LINE_TAX_AMBIGUOUS",
  "RECIPIENT_MISMATCH",
  "RECIPIENT_UNCONFIGURED",
] as const;
export type UnsupportedCause = {
  cause: (typeof UNSUPPORTED_CAUSES)[number];
  value: string;
  /** E1: present only when `value` was cut to its first 64 characters. */
  length?: number;
};

const ALLOWED_TYPES: readonly string[] = ["SATIS", "TEVKIFAT"];
const ALLOWED_PROFILES: readonly string[] = ["TEMELFATURA", "TICARIFATURA"];
export const VAT_TAX_TYPE = "0015";
export const EINVOICE_CURRENCY = "TRY";

/**
 * ADR-0010 §8: copy of `WithholdingTaxTypeWithPercent` (UBL-TR_Codelist.xml:17, schematron
 * 2026-08-21): code followed by its percent. A code GİB adds later is quarantined until this list
 * is updated in its own commit; the test compares it with the vendored codelist.
 */
export const WITHHOLDING_CODE_PERCENTS: ReadonlySet<string> = new Set(
  (
    "60130,60140,60290,60350,60370,60450,60550,60690,60790,60890,60950,60970,61090,61190,61270," +
    "61290,61370,61390,61450,61550,61570,61650,61770,61870,61970,62070,62190,62290,62350,62420," +
    "62530,62620,65090,65050,65070,65020,65030,62740,62750,801100,802100,803100,804100,805100," +
    "806100,807100,808100,809100,810100,811100,812100,813100,814100,815100,816100,817100,818100," +
    "819100,820100,821100,822100,823100,824100,825100"
  ).split(","),
);

export const typeCause = (type: string): UnsupportedCause | null =>
  ALLOWED_TYPES.includes(type) ? null : { cause: "TYPE", value: type };

export const profileCause = (profile: string): UnsupportedCause | null =>
  ALLOWED_PROFILES.includes(profile) ? null : { cause: "PROFILE", value: profile };

/** ADR-0010 §8: withholding ratio in tenths, or null when the (code, percent) pair is unsupported. */
export function withholdingTenthsOf(code: string, percentText: string): number | null {
  const percent = parseDecimalText(percentText, 0);
  if (!percent.ok || !WITHHOLDING_CODE_PERCENTS.has(`${code}${percent.value}`)) return null;
  if (percent.value % 10 !== 0) return null;
  const tenths = percent.value / 10;
  return SUPPORTED_WITHHOLDING_TENTHS.includes(tenths) ? tenths : null;
}

type Resolution =
  | { ok: true; code: string | null }
  | { ok: false; cause: UnsupportedCause & { cause: `WITHHOLDING_${string}` } };

/** ADR-0010 §8: the line's own code wins; else the single header code; else none. */
export function resolveWithholding(
  headerCodes: readonly string[],
  lineCode: string | null,
): Resolution {
  if (lineCode !== null) {
    if (headerCodes.length > 0 && !headerCodes.includes(lineCode)) {
      return { ok: false, cause: { cause: "WITHHOLDING_INCONSISTENT", value: lineCode } };
    }
    return { ok: true, code: lineCode };
  }
  if (headerCodes.length > 1) {
    return { ok: false, cause: { cause: "WITHHOLDING_AMBIGUOUS", value: headerCodes.join(",") } };
  }
  return { ok: true, code: headerCodes[0] ?? null };
}

type VatRate =
  | { ok: true; rate: number }
  | { ok: false; cause: UnsupportedCause }
  | { ok: false; error: "FORMAT" };

/** ADR-0010 §8: `Percent` must be a whole number in SUPPORTED_VAT_RATES; unreadable is FORMAT. */
export function vatRateOf(text: string): VatRate {
  const parsed = parseDecimalText(text, 0);
  if (!parsed.ok && parsed.error === "FORMAT") return { ok: false, error: "FORMAT" };
  if (parsed.ok && SUPPORTED_VAT_RATES.includes(parsed.value)) {
    return { ok: true, rate: parsed.value };
  }
  return { ok: false, cause: { cause: "VAT_RATE", value: text } };
}

/** ADR-0010 §6: exactly one VKN/TCKN candidate, equal to COMPANY_TAX_ID. */
export function recipientCause(
  candidates: readonly string[],
  companyTaxId: string | undefined,
): UnsupportedCause | null {
  const value = candidates.join(",");
  if (companyTaxId === undefined) return { cause: "RECIPIENT_UNCONFIGURED", value };
  return candidates.length === 1 && candidates[0] === companyTaxId
    ? null
    : { cause: "RECIPIENT_MISMATCH", value };
}

export type Bounded = { ok: true; value: string } | { ok: false; head: string; length: number };

const CODE = new RegExp(`^[A-Z0-9_]{1,${EINVOICE_CODE_MAX}}$`);
const XML_TRIM = /^[ \t\n\r]+|[ \t\n\r]+$/g;

/** ADR-0010 §11 (E1): a trimmed code of at most 64 `[A-Z0-9_]`; else its head and length. */
export function boundCode(raw: string): Bounded {
  const value = raw.replace(XML_TRIM, "");
  if (CODE.test(value)) return { ok: true, value };
  return { ok: false, head: value.slice(0, EINVOICE_CODE_MAX), length: [...value].length };
}

/** ADR-0010 §11 (E1): at most 256 Unicode code points. */
export function boundSupplierName(raw: string): Bounded {
  const points = [...raw];
  if (points.length <= SUPPLIER_NAME_MAX) return { ok: true, value: raw };
  return {
    ok: false,
    head: points.slice(0, EINVOICE_CODE_MAX).join(""),
    length: points.length,
  };
}

/** ADR-0010 §11: fixed cause order; each distinct (cause, value) once, first-seen within a cause. */
export function orderCauses(causes: readonly UnsupportedCause[]): UnsupportedCause[] {
  const seen = new Set<string>();
  const unique = causes.filter((c) => {
    const key = `${c.cause}\u0000${c.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = (c: UnsupportedCause) => UNSUPPORTED_CAUSES.indexOf(c.cause);
  return unique
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
    .map(({ c }) => capValue(c));
}

/** E1: the audit gets at most 64 code points of a raw value, plus the full length. */
function capValue(c: UnsupportedCause): UnsupportedCause {
  const points = [...c.value];
  if (points.length <= EINVOICE_CODE_MAX) return c;
  return { ...c, value: points.slice(0, EINVOICE_CODE_MAX).join(""), length: points.length };
}

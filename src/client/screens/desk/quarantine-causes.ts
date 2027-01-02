/**
 * Why the gate refused a document's content (K29.3), in the words the row and the full screen
 * share. An e-Fatura's causes are what the gate audited; a PDF's are computed again (ADR-0020 §2).
 */
import { unsupportedContent } from "../../../domain/document";
import type { UnsupportedCause } from "../../../domain/einvoice-gate";
import { maskTaxId } from "../../../domain/tax-id";
import type { DocumentDetail } from "../../api";
import { formatVatRate, formatWithholding } from "../../format/money";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";

type Cause = Pick<UnsupportedCause, "cause" | "value" | "length">;

function shownValue({ cause, value, length }: Cause, lang: Lang): string {
  if (cause === "VAT_RATE") {
    const rate = Number(value);
    return Number.isInteger(rate) ? formatVatRate(rate, lang) : value;
  }
  if (cause !== "RECIPIENT_MISMATCH" && cause !== "RECIPIENT_UNCONFIGURED") return value;
  // Tax numbers: a cut value ends in half a number, and a person's number is masked.
  const numbers = value.split(",");
  return (length === undefined ? numbers : numbers.slice(0, -1)).map(maskTaxId).join(", ");
}

/** The named causes in the order audited, each with its raw code for the full screen. */
export function xmlCauses(
  audit: readonly { after: unknown }[],
  t: Dictionary,
  lang: Lang,
): { code: string; words: string }[] {
  const found = audit
    .map((e) => (e.after as { causes?: Cause[] } | null)?.causes)
    .find((c) => c !== undefined);
  const names = t.documents.einvoice.causeNames;
  return (found ?? []).map((c) => {
    const value = shownValue(c, lang);
    return { code: c.cause, words: value ? `${names[c.cause]}: ${value}` : names[c.cause] };
  });
}

export function pdfCauses(
  doc: Pick<DocumentDetail, "currency" | "fields">,
  t: Dictionary,
  lang: Lang,
): string[] {
  if (!doc.fields) return [];
  const u = t.documents.pane.unsupported;
  return unsupportedContent({ currency: doc.currency, lines: doc.fields.lines }).map((c) => {
    if (c.kind === "CURRENCY") return u.CURRENCY(c.value);
    if (c.kind === "VAT_RATE") return u.VAT_RATE(formatVatRate(c.value, lang));
    return u.WITHHOLDING(formatWithholding(c.value));
  });
}

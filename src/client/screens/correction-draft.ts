import type { DocumentFields } from "../../contracts/documents";
import { formatDateInput, parseDateInput } from "../format/date-input";
import {
  formatMinorPlain,
  formatQuantityMilli,
  parseMoney,
  parseQuantityMilli,
} from "../format/money";
import type { Lang } from "../i18n/lang";

type MoneyKey = "netMinor" | "vatMinor" | "grossMinor";
export type LineDraft = {
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  vatRate: number;
  net: string;
  vat: string;
};
export type Draft = Omit<DocumentFields, MoneyKey | "lines"> &
  Record<MoneyKey, string> & { lines: LineDraft[] };

/** Contract values → the text the operator edits, in the active language. */
export function toDraft(f: DocumentFields, lang: Lang): Draft {
  const money = (v: number) => formatMinorPlain(v, lang);
  return {
    departmentId: f.departmentId,
    supplierTaxId: f.supplierTaxId,
    invoiceNo: f.invoiceNo,
    invoiceDate: formatDateInput(f.invoiceDate, lang),
    netMinor: money(f.netMinor),
    vatMinor: money(f.vatMinor),
    grossMinor: money(f.grossMinor),
    lines: f.lines.map((l) => ({
      description: l.description,
      quantity: formatQuantityMilli(l.quantityMilli, lang),
      unitPrice: money(l.unitPriceMinor),
      discount: money(l.discountMinor),
      vatRate: l.vatRate,
      net: money(l.netMinor),
      vat: money(l.vatMinor),
    })),
  };
}

export type FieldErrors = Record<string, "money" | "quantity" | "taxId" | "date">;

/** Text → integer contract values; every unreadable field is reported by its contract path. */
export function fromDraft(
  d: Draft,
  lang: Lang,
): { ok: true; fields: DocumentFields } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const money = (path: string, text: string) => {
    const v = parseMoney(text, lang);
    if (v === null) errors[path] = "money";
    return v ?? 0;
  };
  if (!/^\d{10,11}$/.test(d.supplierTaxId.trim())) errors.supplierTaxId = "taxId";
  const invoiceDate = parseDateInput(d.invoiceDate, lang);
  if (invoiceDate === null) errors.invoiceDate = "date";
  const fields: DocumentFields = {
    departmentId: d.departmentId,
    supplierTaxId: d.supplierTaxId.trim(),
    invoiceNo: d.invoiceNo,
    invoiceDate: invoiceDate ?? "",
    netMinor: money("netMinor", d.netMinor),
    vatMinor: money("vatMinor", d.vatMinor),
    grossMinor: money("grossMinor", d.grossMinor),
    lines: d.lines.map((l, i) => {
      const quantityMilli = parseQuantityMilli(l.quantity, lang);
      if (quantityMilli === null) errors[`lines.${i}.quantityMilli`] = "quantity";
      return {
        description: l.description,
        quantityMilli: quantityMilli ?? 0,
        unitPriceMinor: money(`lines.${i}.unitPriceMinor`, l.unitPrice),
        discountMinor: money(`lines.${i}.discountMinor`, l.discount),
        vatRate: l.vatRate,
        netMinor: money(`lines.${i}.netMinor`, l.net),
        vatMinor: money(`lines.${i}.vatMinor`, l.vat),
      };
    }),
  };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, fields };
}

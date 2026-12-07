import { CURRENCY } from "../../contracts/budget";
import type { DocumentFields } from "../../contracts/documents";
import { type ArithmeticCheck, arithmeticChecks, validateExtraction } from "../../domain/document";
import { formatDateInput, parseDateInput } from "../format/date-input";
import {
  formatMinorPlain,
  formatQuantityMilli,
  parseMoney,
  parseQuantityMilli,
} from "../format/money";
import type { Lang } from "../i18n/lang";

type MoneyKey =
  | "documentDiscountMinor"
  | "netMinor"
  | "vatMinor"
  | "grossMinor"
  | "withheldVatMinor"
  | "payableMinor";
export type LineDraft = {
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  vatRate: number;
  withholdingTenths: number;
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
    documentDiscountMinor: money(f.documentDiscountMinor),
    withheldVatMinor: money(f.withheldVatMinor),
    payableMinor: money(f.payableMinor),
    lines: f.lines.map((l) => ({
      description: l.description,
      quantity: formatQuantityMilli(l.quantityMilli, lang),
      unitPrice: money(l.unitPriceMinor),
      discount: money(l.discountMinor),
      vatRate: l.vatRate,
      withholdingTenths: l.withholdingTenths,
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
    documentDiscountMinor: money("documentDiscountMinor", d.documentDiscountMinor),
    withheldVatMinor: money("withheldVatMinor", d.withheldVatMinor),
    payableMinor: money("payableMinor", d.payableMinor),
    lines: d.lines.map((l, i) => {
      const quantityMilli = parseQuantityMilli(l.quantity, lang);
      if (quantityMilli === null) errors[`lines.${i}.quantityMilli`] = "quantity";
      return {
        description: l.description,
        quantityMilli: quantityMilli ?? 0,
        unitPriceMinor: money(`lines.${i}.unitPriceMinor`, l.unitPrice),
        discountMinor: money(`lines.${i}.discountMinor`, l.discount),
        vatRate: l.vatRate,
        withholdingTenths: l.withholdingTenths,
        netMinor: money(`lines.${i}.netMinor`, l.net),
        vatMinor: money(`lines.${i}.vatMinor`, l.vat),
      };
    }),
  };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, fields };
}

const LINE_KEY: Record<
  string,
  Exclude<keyof LineDraft, "description" | "vatRate" | "withholdingTenths">
> = {
  quantityMilli: "quantity",
  unitPriceMinor: "unitPrice",
  discountMinor: "discount",
  netMinor: "net",
  vatMinor: "vat",
};
type TopText = "supplierTaxId" | "invoiceNo" | "invoiceDate" | MoneyKey;

/** The draft text at a contract path ("netMinor", "lines.1.vatMinor"). */
export function draftText(d: Draft, path: string): string {
  const m = /^lines\.(\d+)\.(\w+)$/.exec(path);
  if (!m) return d[path as TopText];
  const key = LINE_KEY[m[2] ?? ""];
  return key ? (d.lines[Number(m[1])]?.[key] ?? "") : "";
}

export function withDraftText(d: Draft, path: string, text: string): Draft {
  const m = /^lines\.(\d+)\.(\w+)$/.exec(path);
  if (!m) return { ...d, [path as TopText]: text };
  const i = Number(m[1]);
  const key = LINE_KEY[m[2] ?? ""];
  if (!key) return d;
  return { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, [key]: text } : l)) };
}

export const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

export type LiveGate = {
  errors: FieldErrors;
  /** null while a field cannot be read: the gate has nothing to compare. */
  checks: ArithmeticCheck[] | null;
  computed: { netMinor: number; vatMinor: number }[] | null;
};

/** The gate on the unsaved draft, through the domain itself (DESIGN §8d): what Save would see. */
export function liveGate(d: Draft, lang: Lang): LiveGate {
  const parsed = fromDraft(d, lang);
  if (!parsed.ok) return { errors: parsed.errors, checks: null, computed: null };
  const input = { ...parsed.fields, currency: CURRENCY };
  const { lines } = validateExtraction(input);
  return { errors: {}, checks: arithmeticChecks(input, lines), computed: lines };
}

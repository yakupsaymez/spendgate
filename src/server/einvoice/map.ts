// ADR-0010 §6–§11: a UBL-TR Invoice tree → the shared extraction shape, the UNSUPPORTED causes
// and the e-Fatura header. A ParseFail anywhere wins over every cause (§11 order: PARSE_FAILED
// before UNSUPPORTED_CONTENT). Amounts go through decimal-text only: no float, never rounded.
import type { Extraction } from "../../contracts/documents";
import { parseDecimalText } from "../../domain/decimal-text";
import {
  type Bounded,
  boundCode,
  boundSupplierName,
  EINVOICE_CURRENCY,
  orderCauses,
  profileCause,
  recipientCause,
  resolveWithholding,
  typeCause,
  type UnsupportedCause,
  VAT_TAX_TYPE,
  vatRateOf,
  withholdingTenthsOf,
} from "../../domain/einvoice-gate";
import { vatOf } from "../../domain/invoice-math";
import type { XmlElement } from "./safe-parse";
import {
  all,
  attributeValues,
  first,
  partyName,
  type Step,
  subtotals,
  taxIdCandidates,
  textAt,
  trimXml,
} from "./ubl-read";

export type ParseFailure = {
  cause:
    | "XML_MISSING_FIELD"
    | "XML_NUMBER"
    | "XML_TEXT_BOUND"
    | "XML_SUPPLIER_ID"
    | "XML_CHARGE_INDICATOR"
    | "XML_LINES";
  field: string;
  /** E1: only the first 64 characters of an over-long value, and its length. */
  head?: string;
  length?: number;
};

export class ParseFail extends Error {
  constructor(readonly failure: ParseFailure) {
    super(failure.cause);
  }
}

type EinvoiceHeader = { profile: string; type: string; supplierName: string | null };
export type Mapped = {
  einvoice: EinvoiceHeader;
  causes: UnsupportedCause[];
  /** AC15.7: charges with a zero amount, ignored but audited. */
  zeroCharges: number;
  /** P2-4: lines whose VAT came from the document's single rate, audited. */
  lineTaxMissing: number[];
  /** `null` when a value cannot be represented without rounding or guessing (causes say why). */
  extraction: Extraction | null;
};

const MAX_LINES = 500;
const MAX_RECORD_VAT_RATE = 100; // extractionSchema line vatRate.max(100)
const TAX_ID = /^\d{10,11}$/;
const LMT: Step = "cac:LegalMonetaryTotal";

function bounded(result: Bounded, field: string): string {
  if (result.ok) return result.value;
  const { head, length } = result;
  throw new ParseFail({ cause: "XML_TEXT_BOUND", field, head, length });
}

class Reader {
  readonly causes: UnsupportedCause[] = [];
  /** P2-4: 1-based numbers of lines whose VAT was computed from the document's single rate. */
  readonly lineTaxMissing: number[] = [];
  complete = true;
  zeroCharges = 0;

  fail(cause: ParseFailure["cause"], field: string): never {
    throw new ParseFail({ cause, field });
  }

  unsupported(cause: UnsupportedCause | null, incomplete = false): void {
    if (cause) this.causes.push(cause);
    if (incomplete) this.complete = false;
  }

  required(from: XmlElement, field: string, ...steps: Step[]): string {
    return textAt(from, ...steps) ?? this.fail("XML_MISSING_FIELD", field);
  }

  code(raw: string, field: string): string {
    return bounded(boundCode(raw), field);
  }

  /** §5 (P2-2): an absent or empty TaxTypeCode is a missing required field, as ProfileID is. */
  taxCode(raw: string): string {
    if (trimXml(raw) === "") this.fail("XML_MISSING_FIELD", "TaxTypeCode");
    return this.code(raw, "TaxTypeCode");
  }

  /** §7, §9: FORMAT → PARSE_FAILED; PRECISION → cause, and no value (never rounded). */
  number(text: string, field: string, scale: number): number | null {
    const parsed = parseDecimalText(text, scale);
    if (parsed.ok) return parsed.value;
    if (parsed.error === "FORMAT") this.fail("XML_NUMBER", field);
    this.unsupported({ cause: "PRECISION_UNSUPPORTED", value: trimXml(text) }, true);
    return null;
  }

  /** The element at `steps` (its local name is the field), read at `scale`. */
  read(from: XmlElement, scale: number, ...steps: Step[]): number | null {
    const field = (steps.at(-1) ?? "").slice(4);
    return this.number(this.required(from, field, ...steps), field, scale);
  }

  /** §7, §10: allowances (`false`) are summed as a discount; a positive charge (`true`) is CHARGE. */
  allowances(parent: XmlElement): number {
    let discount = 0;
    for (const entry of all(parent, "cac:AllowanceCharge")) {
      const indicator = trimXml(textAt(entry, "cbc:ChargeIndicator") ?? "");
      if (indicator !== "true" && indicator !== "false") {
        this.fail("XML_CHARGE_INDICATOR", "ChargeIndicator");
      }
      const amount = this.read(entry, 2, "cbc:Amount");
      if (amount === null) continue;
      if (indicator === "false") discount += amount;
      else if (amount > 0) {
        this.unsupported({ cause: "CHARGE", value: trimXml(textAt(entry, "cbc:Amount") ?? "") });
      } else this.zeroCharges += 1;
    }
    return discount;
  }

  /** §7, §8: 0015 subtotals give VAT and rates; any other TaxTypeCode is TAX_TYPE. */
  taxes(parent: XmlElement): { vat: number; rates: number[]; found: boolean } {
    let vat = 0;
    let found = false;
    const rates = new Set<number>();
    for (const sub of all(parent, "cac:TaxTotal").flatMap(subtotals)) {
      const code = this.taxCode(sub.code);
      if (code !== VAT_TAX_TYPE) {
        this.unsupported({ cause: "TAX_TYPE", value: code });
        continue;
      }
      found = true;
      vat += this.read(sub.element, 2, "cbc:TaxAmount") ?? 0;
      const rate = vatRateOf(sub.percent);
      if (rate.ok) rates.add(rate.rate);
      else if ("error" in rate) this.fail("XML_NUMBER", "Percent");
      else {
        // VAT_RATE: a whole rate the schema holds (18) is kept; 20.5 or 150 withholds it (#70).
        const whole = parseDecimalText(sub.percent, 0);
        const kept = whole.ok && whole.value <= MAX_RECORD_VAT_RATE;
        this.unsupported(rate.cause, !kept);
        if (kept) rates.add(whole.value);
      }
    }
    return { vat, rates: [...rates], found };
  }

  /** §8: (code → tenths) of every withholding subtotal; unsupported pairs are TAX_TYPE. */
  withholdings(parent: XmlElement): { amount: number; tenths: Map<string, number | null> } {
    let amount = 0;
    const tenths = new Map<string, number | null>();
    for (const total of all(parent, "cac:WithholdingTaxTotal")) {
      amount += this.read(total, 2, "cbc:TaxAmount") ?? 0;
      for (const sub of subtotals(total)) {
        const code = this.taxCode(sub.code);
        const value = withholdingTenthsOf(code, sub.percent);
        if (value === null) this.unsupported({ cause: "TAX_TYPE", value: code });
        tenths.set(code, value);
      }
    }
    return { amount, tenths };
  }
}

function header(r: Reader, root: XmlElement, companyTaxId: string | undefined) {
  const profile = r.code(r.required(root, "ProfileID", "cbc:ProfileID"), "ProfileID");
  const typeText = r.required(root, "InvoiceTypeCode", "cbc:InvoiceTypeCode");
  const type = r.code(typeText, "InvoiceTypeCode");
  r.unsupported(typeCause(type));
  r.unsupported(profileCause(profile));
  const invoiceNo = trimXml(r.required(root, "ID", "cbc:ID"));
  const invoiceDate = trimXml(r.required(root, "IssueDate", "cbc:IssueDate"));
  const currencyText = r.required(root, "DocumentCurrencyCode", "cbc:DocumentCurrencyCode");
  const currency = r.code(currencyText, "DocumentCurrencyCode");
  const ids = attributeValues(root, "currencyID").map((c) => r.code(c, "currencyID"));
  const codes = [currency, ...ids];
  for (const code of codes) {
    if (code !== EINVOICE_CURRENCY) r.unsupported({ cause: "CURRENCY", value: code });
  }
  const supplier = first(root, "cac:AccountingSupplierParty");
  const supplierIds = taxIdCandidates(supplier);
  const supplierTaxId = supplierIds[0] ?? "";
  if (supplierIds.length !== 1 || !TAX_ID.test(supplierTaxId)) {
    r.fail("XML_SUPPLIER_ID", "AccountingSupplierParty");
  }
  const rawName = partyName(supplier);
  const supplierName = rawName === null ? null : bounded(boundSupplierName(rawName), "PartyName");
  const recipient = taxIdCandidates(first(root, "cac:AccountingCustomerParty"));
  r.unsupported(recipientCause(recipient, companyTaxId));
  return { profile, type, supplierName, supplierTaxId, invoiceNo, invoiceDate, currency };
}

function mapLine(
  r: Reader,
  line: XmlElement,
  index: number,
  doc: { rates: number[]; withholding: Map<string, number | null> },
) {
  const quantityMilli = r.read(line, 3, "cbc:InvoicedQuantity");
  const unitPriceMinor = r.read(line, 2, "cac:Price", "cbc:PriceAmount");
  const netMinor = r.read(line, 2, "cbc:LineExtensionAmount");
  const discountMinor = r.allowances(line);
  const tax = r.taxes(line);
  // §7: the line's own 0015 rate; else the document's single rate.
  const rates = tax.rates.length > 0 ? tax.rates : doc.rates;
  if (rates.length !== 1) {
    r.unsupported({ cause: "LINE_TAX_AMBIGUOUS", value: String(index + 1) }, true);
  }
  const own = r.withholdings(line);
  const ownCodes = [...own.tenths.keys()];
  if (ownCodes.length > 1) {
    r.unsupported({ cause: "WITHHOLDING_AMBIGUOUS", value: ownCodes.join(",") }, true);
  }
  const resolved = resolveWithholding([...doc.withholding.keys()], ownCodes[0] ?? null);
  let withholdingTenths: number | null = 0;
  if (!resolved.ok) r.unsupported(resolved.cause, true);
  else if (resolved.code !== null) {
    const code = resolved.code;
    withholdingTenths = own.tenths.get(code) ?? doc.withholding.get(code) ?? null;
  }
  const description = trimXml(textAt(line, "cac:Item", "cbc:Name") ?? "");
  const vatRate = rates[0] ?? 0;
  // §7 (P2-4): no 0015 subtotal on the line → its VAT is M2 of its net at the single rate,
  // written as the read value; the header checks (M3 vatSum, net + VAT = gross) still apply.
  let vatMinor = tax.vat;
  if (!tax.found && rates.length === 1 && netMinor !== null) {
    vatMinor = Number(vatOf(BigInt(netMinor), vatRate));
    r.lineTaxMissing.push(index + 1);
  }
  const values = [quantityMilli, unitPriceMinor, netMinor, withholdingTenths];
  if (values.some((v) => v === null)) r.complete = false;
  return {
    description,
    quantityMilli: quantityMilli ?? 0,
    unitPriceMinor: unitPriceMinor ?? 0,
    discountMinor,
    netMinor: netMinor ?? 0,
    vatMinor,
    vatRate,
    withholdingTenths: withholdingTenths ?? 0,
  };
}

export function mapInvoice(root: XmlElement, companyTaxId: string | undefined): Mapped {
  const r = new Reader();
  const head = header(r, root, companyTaxId);
  const headerTax = r.taxes(root);
  const withheld = r.withholdings(root);
  const documentDiscountMinor = r.allowances(root);
  const netMinor = r.read(root, 2, LMT, "cbc:TaxExclusiveAmount");
  const grossMinor = r.read(root, 2, LMT, "cbc:TaxInclusiveAmount");
  const payableMinor = r.read(root, 2, LMT, "cbc:PayableAmount");
  const invoiceLines = all(root, "cac:InvoiceLine");
  if (invoiceLines.length === 0 || invoiceLines.length > MAX_LINES) {
    r.fail("XML_LINES", "InvoiceLine");
  }
  const doc = { rates: headerTax.rates, withholding: withheld.tenths };
  const lines = invoiceLines.map((line, index) => mapLine(r, line, index, doc));

  const { profile, type, supplierName } = head;
  const result = { einvoice: { profile, type, supplierName }, causes: orderCauses(r.causes) };
  const audited = { zeroCharges: r.zeroCharges, lineTaxMissing: r.lineTaxMissing };
  if (!r.complete || netMinor === null || grossMinor === null || payableMinor === null) {
    return { ...result, ...audited, extraction: null };
  }
  const extraction: Extraction = {
    supplierTaxId: head.supplierTaxId,
    invoiceNo: head.invoiceNo,
    invoiceDate: head.invoiceDate,
    currency: head.currency,
    documentDiscountMinor,
    netMinor,
    vatMinor: headerTax.vat,
    grossMinor,
    withheldVatMinor: withheld.amount,
    payableMinor,
    lines,
  };
  return { ...result, ...audited, extraction };
}

// ADR-0010 §6–§11: a UBL-TR Invoice tree → the shared extraction shape, the UNSUPPORTED causes
// and the e-Fatura header. A ParseFail anywhere wins over every cause (§11 order: PARSE_FAILED
// before UNSUPPORTED_CONTENT). Amounts go through decimal-text only: no float, never rounded.
import type { Extraction } from "../../contracts/documents";
import {
  boundSupplierName,
  EINVOICE_CURRENCY,
  orderCauses,
  profileCause,
  recipientCause,
  resolveWithholding,
  typeCause,
  type UnsupportedCause,
} from "../../domain/einvoice-gate";
import { normalizeEttn } from "../../domain/ettn";
import { vatOf } from "../../domain/invoice-math";
import { bounded, ParseFail, Reader } from "./reader";
import type { XmlElement } from "./safe-parse";
import {
  all,
  attributeValues,
  first,
  partyName,
  type Step,
  taxIdCandidates,
  textAt,
  trimXml,
} from "./ubl-read";

type EinvoiceHeader = {
  profile: string;
  type: string;
  supplierName: string | null;
  /** AC16.1: canonical (trimmed, lower-case) ETTN. */
  ettn: string;
};
export type Mapped = {
  einvoice: EinvoiceHeader;
  /** cbc:IssueDate as written (trimmed); ADR-0016 §1 checks SigningTime against it. */
  issueDate: string;
  causes: UnsupportedCause[];
  /** AC15.7: charges with a zero amount, ignored but audited. */
  zeroCharges: number;
  /** P2-4: lines whose VAT came from the document's single rate, audited. */
  lineTaxMissing: number[];
  /** `null` when a value cannot be represented without rounding or guessing (causes say why). */
  extraction: Extraction | null;
};

const MAX_LINES = 500;
const TAX_ID = /^\d{10,11}$/;
const LMT: Step = "cac:LegalMonetaryTotal";
const AUDIT_HEAD = 64; // ADR-0010 §11 (E1): only the first 64 characters reach the audit

/**
 * AC16.1 (K16.1): cbc:UUID is mandatory; absent or empty is a missing field (ADR-0010 §5), a value
 * that is not a UUID cannot be mapped to the `uuid` column (N2: XML_ETTN_FORMAT).
 */
function ettnOf(r: Reader, root: XmlElement): string {
  const text = trimXml(textAt(root, "cbc:UUID") ?? "");
  if (text === "") r.fail("XML_MISSING_FIELD", "UUID");
  const ettn = normalizeEttn(text);
  if (ettn !== null) return ettn;
  const chars = [...text];
  throw new ParseFail({
    cause: "XML_ETTN_FORMAT",
    field: "UUID",
    head: chars.slice(0, AUDIT_HEAD).join(""),
    length: chars.length,
  });
}

function header(r: Reader, root: XmlElement, companyTaxId: string | undefined) {
  const profile = r.code(r.required(root, "ProfileID", "cbc:ProfileID"), "ProfileID");
  const typeText = r.required(root, "InvoiceTypeCode", "cbc:InvoiceTypeCode");
  const type = r.code(typeText, "InvoiceTypeCode");
  r.unsupported(typeCause(type));
  r.unsupported(profileCause(profile));
  const ettn = ettnOf(r, root);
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
  return { profile, type, supplierName, ettn, supplierTaxId, invoiceNo, invoiceDate, currency };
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

  const { profile, type, supplierName, ettn } = head;
  const result = {
    einvoice: { profile, type, supplierName, ettn },
    issueDate: head.invoiceDate,
    causes: orderCauses(r.causes),
  };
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

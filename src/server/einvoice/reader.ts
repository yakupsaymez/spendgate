// ADR-0010 §5, §7–§11: the stateful reader behind map.ts. It collects UNSUPPORTED causes and
// audit counters, and throws ParseFail for anything that is PARSE_FAILED (§11 order).
import { parseDecimalText } from "../../domain/decimal-text";
import {
  type Bounded,
  boundCode,
  type UnsupportedCause,
  VAT_TAX_TYPE,
  vatRateOf,
  withholdingTenthsOf,
} from "../../domain/einvoice-gate";
import type { XmlElement } from "./safe-parse";
import { all, type Step, subtotals, textAt, trimXml } from "./ubl-read";

export type ParseFailure = {
  cause:
    | "XML_MISSING_FIELD"
    | "XML_NUMBER"
    | "XML_TEXT_BOUND"
    | "XML_SUPPLIER_ID"
    | "XML_CHARGE_INDICATOR"
    | "XML_LINES"
    | "XML_ETTN_FORMAT";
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

const MAX_RECORD_VAT_RATE = 100; // extractionSchema line vatRate.max(100)

export function bounded(result: Bounded, field: string): string {
  if (result.ok) return result.value;
  const { head, length } = result;
  throw new ParseFail({ cause: "XML_TEXT_BOUND", field, head, length });
}

export class Reader {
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

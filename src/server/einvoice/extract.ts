// ADR-0010 §5, §11: the e-Fatura intake path in its result order: 413/415 (no row) →
// PARSE_FAILED → mapped (UNSUPPORTED causes or a clean extraction for the domain gate).
// The LLM adapter is never involved (AC15.1).
import { type Mapped, mapInvoice } from "./map";
import { ParseFail, type ParseFailure } from "./reader";
import { safeParseXml, type XmlRejectReason } from "./safe-parse";

export type EinvoiceOutcome =
  | { kind: "REJECTED"; status: 413 | 415; reason: XmlRejectReason }
  | { kind: "PARSE_FAILED"; failure: ParseFailure }
  | ({ kind: "MAPPED" } & Mapped);

export function extractEinvoice(
  bytes: Uint8Array,
  companyTaxId: string | undefined,
): EinvoiceOutcome {
  const parsed = safeParseXml(bytes);
  if (!parsed.ok) return { kind: "REJECTED", status: parsed.status, reason: parsed.reason };
  try {
    return { kind: "MAPPED", ...mapInvoice(parsed.root, companyTaxId) };
  } catch (error) {
    if (error instanceof ParseFail) return { kind: "PARSE_FAILED", failure: error.failure };
    throw error;
  }
}

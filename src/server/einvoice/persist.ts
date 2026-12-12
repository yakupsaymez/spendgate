// ADR-0010 §5, §11, §12: the e-Fatura outcome → the same document row and audit as the LLM path,
// with `source = EINVOICE_XML` and the e-Fatura header. The domain and duplicate gates are shared.
import type { Db } from "../../db/client";
import {
  type NewDocument,
  persistExtraction,
  persistXmlParseFailed,
  persistXmlUnsupported,
} from "../document-store";
import type { EinvoiceOutcome } from "./extract";

export function persistEinvoice(
  db: Db,
  base: NewDocument,
  outcome: Exclude<EinvoiceOutcome, { kind: "REJECTED" }>,
) {
  // PARSE_FAILED: profile and type columns stay NULL (ADR-0010 §5).
  if (outcome.kind === "PARSE_FAILED") return persistXmlParseFailed(db, base, outcome.failure);
  // Slice 16 (item 11): every quarantine but PARSE_FAILED stores the ETTN; only live rows hold it.
  const { profile, type, supplierName, ettn } = outcome.einvoice;
  const einvoice = { einvoiceProfile: profile, einvoiceType: type, supplierName, ettn };
  const withHeader = { ...base, einvoice };
  const { causes, zeroCharges, lineTaxMissing } = outcome;
  const verdict = { causes, zeroCharges, lineTaxMissing };
  if (outcome.extraction === null) return persistXmlUnsupported(db, withHeader, verdict);
  return persistExtraction(db, withHeader, { ok: true, raw: outcome.extraction }, verdict);
}

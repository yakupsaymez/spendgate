// ADR-0010 §5, §11, §12: the e-Fatura outcome → the same document row and audit as the LLM path,
// with `source = EINVOICE_XML` and the e-Fatura header. The domain and duplicate gates are shared.
// ADR-0016 §4: the signature verdict is written on every row this path creates.
import type { Db } from "../../db/client";
import { judgeSignature, type SignatureJudgement } from "../../domain/einvoice-signature";
import {
  type NewDocument,
  persistExtraction,
  persistXmlParseFailed,
  persistXmlUnsupported,
} from "../document-store";
import type { EinvoiceOutcome } from "./extract";
import { verifyInvoiceSignature } from "./signature/verify";
import type { VerifyOptions } from "./signature/xades";

type Taken = Exclude<EinvoiceOutcome, { kind: "REJECTED" }>;

/** ADR-0016 §1, §4: crypto and path in the shell, then the pure range and status rules. */
export function judgeEinvoiceSignature(
  bytes: Uint8Array,
  outcome: Taken,
  opts: VerifyOptions,
): SignatureJudgement {
  const issueDate = outcome.kind === "MAPPED" ? outcome.issueDate : null;
  return judgeSignature(verifyInvoiceSignature(bytes, opts), issueDate);
}

/** Audit `after.signature`: status, trust only on VALID, and the detail codes (ADR-0016 §4). */
const auditOf = (j: SignatureJudgement) => ({
  status: j.status,
  ...(j.trust ? { trust: j.trust } : {}),
  causes: j.causes,
});

export function persistEinvoice(
  db: Db,
  base: NewDocument,
  outcome: Taken,
  judgement: SignatureJudgement,
) {
  const signature = {
    signatureStatus: judgement.status,
    signerName: judgement.signer?.name ?? null,
    signerId: judgement.signer?.id ?? null,
    signerCertSerial: judgement.signer?.certSerial ?? null,
    signatureTrust: judgement.trust,
  };
  const audit = auditOf(judgement);
  const signed = { ...base, signature };
  // PARSE_FAILED: profile and type columns stay NULL (ADR-0010 §5); it outranks the signature.
  if (outcome.kind === "PARSE_FAILED") {
    return persistXmlParseFailed(db, signed, outcome.failure, audit);
  }
  // Slice 16 (item 11): every quarantine but PARSE_FAILED stores the ETTN; only live rows hold it.
  const { profile, type, supplierName, ettn } = outcome.einvoice;
  const einvoice = { einvoiceProfile: profile, einvoiceType: type, supplierName, ettn };
  const withHeader = { ...signed, einvoice };
  const { causes, zeroCharges, lineTaxMissing } = outcome;
  const reason = judgement.quarantine ? ("SIGNATURE_INVALID" as const) : null;
  const verdict = { causes, zeroCharges, lineTaxMissing, signature: { reason, audit } };
  if (outcome.extraction === null) return persistXmlUnsupported(db, withHeader, verdict);
  return persistExtraction(db, withHeader, { ok: true, raw: outcome.extraction }, verdict);
}

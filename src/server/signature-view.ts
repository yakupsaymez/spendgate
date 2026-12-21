import type { documents } from "../db/schema";
import { signatureNoteGroup } from "../domain/einvoice-signature";
import { maskTaxIdOrNull } from "../domain/tax-id";

type DocumentRow = typeof documents.$inferSelect;

/** The detail codes from the audit row that carries `after.signature` (ADR-0016 §4). */
function auditedCauses(audit: readonly { after: unknown }[]): string[] {
  for (const row of audit) {
    const sig = (row.after as { signature?: { causes?: unknown } } | null)?.signature;
    if (Array.isArray(sig?.causes)) return sig.causes.filter((c) => typeof c === "string");
  }
  return [];
}

/**
 * ADR-0016 §8 (PRODUCT SG6, R1): what the link holder sees. No certificate serial, the 11-digit
 * signer id masked; null for NOT_CHECKED (PDF and XML from before Slice 23).
 */
export function approverSignatureOf(doc: DocumentRow) {
  if (doc.signatureStatus === "NOT_CHECKED") return null;
  return {
    status: doc.signatureStatus,
    trust: doc.signatureTrust,
    signerName: doc.signerName,
    signerId: maskTaxIdOrNull(doc.signerId),
  };
}

/**
 * ADR-0016 §4, §8 (PRODUCT SG4–SG6): the staff detail adds the certificate serial, the note group
 * and the raw detail codes. The signer id is masked here too (owner decision, Slice 23 D).
 */
export function signatureOf(doc: DocumentRow, audit: readonly { after: unknown }[]) {
  const base = approverSignatureOf(doc);
  if (base === null) return null;
  const causes = auditedCauses(audit);
  return {
    ...base,
    signerCertSerial: doc.signerCertSerial,
    noteGroup: signatureNoteGroup(doc.signatureStatus, causes),
    causes,
  };
}

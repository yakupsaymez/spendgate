/**
 * AC20.1 / ADR-0013 §2: an 11-digit TCKN identifies a person, so every list and the approver see
 * only its first 3 and last 2 digits. A 10-digit VKN identifies a company and is never masked.
 * Only the document detail (staff session) carries the full value.
 */
const TCKN = /^(\d{3})\d{6}(\d{2})$/;

export function maskTaxId(taxId: string): string {
  const m = TCKN.exec(taxId);
  return m ? `${m[1]}******${m[2]}` : taxId;
}

export const maskTaxIdOrNull = (taxId: string | null): string | null =>
  taxId === null ? null : maskTaxId(taxId);

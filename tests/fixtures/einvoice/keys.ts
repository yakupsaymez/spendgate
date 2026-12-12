// Duplicate-key helpers for e-Fatura suites (AC16.1, AC16.6). The suites truncate once per file,
// not per test, so every upload that must stay independent needs its own invoice number and ETTN.

/** The ETTN (cbc:UUID) of temel-satis.xml, upper case as the fixture writes it (K16.1). */
export const TEMEL_ETTN = "3B1F6E2A-9C4D-4E7B-8A15-2D6C0F9E7A41";

function replaceOnce(text: string, from: string, to: string, label: string): string {
  const parts = text.split(from);
  if (parts.length !== 2) throw new Error(`${label}: must match once, matched ${parts.length - 1}`);
  return parts.join(to);
}

/** A copy of an e-Fatura with another invoice number and/or ETTN (each replaced exactly once). */
export function withKeys(
  xml: string,
  keys: { invoiceNo?: string; ettn?: string; fromNo?: string; fromEttn?: string },
): string {
  let text = xml;
  if (keys.invoiceNo !== undefined) {
    const from = `<cbc:ID>${keys.fromNo ?? "SGF2026000000101"}</cbc:ID>`;
    text = replaceOnce(text, from, `<cbc:ID>${keys.invoiceNo}</cbc:ID>`, "withKeys invoiceNo");
  }
  if (keys.ettn !== undefined) {
    const from = `<cbc:UUID>${keys.fromEttn ?? TEMEL_ETTN}</cbc:UUID>`;
    text = replaceOnce(text, from, `<cbc:UUID>${keys.ettn}</cbc:UUID>`, "withKeys ettn");
  }
  return text;
}

let ettnSeq = 0;
/** A fresh, valid, upper-case ETTN per call (process-local), as GİB samples write them. */
export function freshEttn(): string {
  ettnSeq += 1;
  const tail = `${String(process.pid % 1_000_000).padStart(6, "0")}${String(ettnSeq).padStart(6, "0")}`;
  return `5E5E5E5E-0016-4A16-8A16-${tail}`;
}

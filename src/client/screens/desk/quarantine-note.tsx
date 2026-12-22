import { unsupportedContent } from "../../../domain/document";
import type { DocumentDetail } from "../../api";
import { formatVatRate, formatWithholding } from "../../format/money";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { isXml } from "./einvoice";

/** Q6: one sentence per quarantined document. No AI runs on the XML path, so its notes name none. */
function noteOf(doc: DocumentDetail, t: Dictionary): string | null {
  const reason = doc.quarantineReason;
  if (doc.status !== "QUARANTINED" || !reason) return null;
  // Slice 23: a signature quarantine gets its group note instead (SignatureNote).
  if (reason === "SIGNATURE_INVALID" && doc.signature) return null;
  if (isXml(doc)) {
    const e = t.documents.einvoice;
    if (reason === "PARSE_FAILED") return e.parseFailedNote;
    if (reason === "ARITHMETIC_MISMATCH") return e.arithmeticNote;
    // Slice 16: an e-Fatura duplicate (D1 or ETTN) cannot be corrected.
    if (reason === "DUPLICATE_CONFLICT") return e.duplicateNote;
  }
  return t.labels.reason[reason].note;
}

type After = { causes?: { cause: string; value: string }[]; cause?: string; field?: string };

/** ADR-0010 §11: the raw causes the XML gate audited, as written ("TYPE: IADE"). */
function rawCauses(doc: DocumentDetail, line: (cause: string, value: string) => string) {
  for (const event of doc.audit) {
    const after = (event.after ?? {}) as After;
    if (after.causes) return after.causes.map((c) => line(c.cause, c.value));
    if (after.cause && after.field) return [line(after.cause, after.field)];
  }
  return [];
}

/** ADR-0020 §2: a PDF's causes are not stored; the gate's own rule names them again. */
function computedCauses(doc: DocumentDetail, t: Dictionary, lang: Lang): string[] {
  if (!doc.fields) return [];
  const u = t.documents.pane.unsupported;
  return unsupportedContent({ currency: doc.currency, lines: doc.fields.lines }).map((c) => {
    if (c.kind === "CURRENCY") return u.CURRENCY(c.value);
    if (c.kind === "VAT_RATE") return u.VAT_RATE(formatVatRate(c.value, lang));
    return u.WITHHOLDING(formatWithholding(c.value));
  });
}

/** Why the gate stopped the document: the note, then the causes (raw codes on an XML document). */
export function QuarantineNote({ doc }: { doc: DocumentDetail }) {
  const { t, lang } = useI18n();
  const reason = doc.quarantineReason;
  const xml = isXml(doc);
  const note = noteOf(doc, t);
  let causes: string[] = [];
  if (xml && (reason === "UNSUPPORTED_CONTENT" || reason === "PARSE_FAILED")) {
    causes = rawCauses(doc, t.documents.einvoice.cause);
  } else if (!xml && reason === "UNSUPPORTED_CONTENT" && doc.status === "QUARANTINED") {
    causes = computedCauses(doc, t, lang);
  }
  return (
    <>
      {note && <p>{note}</p>}
      {causes.length > 0 && (
        <ul className="ef-causes" aria-label={t.documents.einvoice.causes}>
          {causes.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the cause order is fixed (§11).
            <li key={i}>{xml ? <code>{c}</code> : c}</li>
          ))}
        </ul>
      )}
    </>
  );
}

import type { DeskRow } from "../../../contracts/desk";
import type { DocumentDetail } from "../../api";
import type { Dictionary } from "../../i18n/dictionary";
import { useI18n } from "../../i18n/provider";
import { duplicateNoteOf } from "./desk-groups";
import { isXml } from "./einvoice";
import { pdfCauses, xmlCauses } from "./quarantine-causes";

/** Q6: the note of one quarantined document. No AI runs on the XML path, so its notes name none. */
function noteOf(doc: DocumentDetail, row: DeskRow | null, t: Dictionary): string | null {
  const reason = doc.quarantineReason;
  if (doc.status !== "QUARANTINED" || !reason) return null;
  // Slice 23: a signature quarantine gets its group note instead (SignatureNote).
  if (reason === "SIGNATURE_INVALID" && doc.signature) return null;
  // The recorded document is known only from the Desk's row.
  if (reason === "DUPLICATE_CONFLICT") return row && duplicateNoteOf(row, t).join(" ");
  if (isXml(doc)) {
    const e = t.documents.einvoice;
    if (reason === "PARSE_FAILED") return e.parseFailedNote;
    if (reason === "ARITHMETIC_MISMATCH") return e.arithmeticNote;
  }
  return t.labels.reason[reason].note;
}

/** The parse error an unreadable e-Fatura was audited with, as written. */
function parseError(doc: DocumentDetail, line: (cause: string, value: string) => string) {
  for (const event of doc.audit) {
    const after = (event.after ?? {}) as { cause?: string; field?: string };
    if (after.cause && after.field) return [line(after.cause, after.field)];
  }
  return [];
}

/** Why the gate stopped the document: the note, then the causes. `row` is null when read by id. */
export function QuarantineNote({ doc, row }: { doc: DocumentDetail; row: DeskRow | null }) {
  const { t, lang } = useI18n();
  const reason = doc.quarantineReason;
  const xml = isXml(doc);
  const note = noteOf(doc, row, t);
  // `code` is the raw code, which only the full screen keeps.
  let causes: { words: string; code?: string }[] = [];
  if (xml && reason === "UNSUPPORTED_CONTENT") {
    causes = xmlCauses(doc.audit, t, lang);
  } else if (xml && reason === "PARSE_FAILED") {
    causes = parseError(doc, t.documents.einvoice.cause).map((words) => ({ words }));
  } else if (reason === "UNSUPPORTED_CONTENT" && doc.status === "QUARANTINED") {
    causes = pdfCauses(doc, t, lang).map((words) => ({ words }));
  }
  return (
    <>
      {note && <p>{note}</p>}
      {causes.length > 0 && (
        <ul className="ef-causes" aria-label={t.documents.einvoice.causes}>
          {causes.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the cause order is fixed (§11).
            <li key={i}>
              {xml && reason === "PARSE_FAILED" ? <code>{c.words}</code> : c.words}
              {c.code && (
                <>
                  {" "}
                  <code>{c.code}</code>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

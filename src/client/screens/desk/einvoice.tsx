import "./einvoice.css";
import type { FormEvent } from "react";
import type { DocumentDetail } from "../../api";
import { departmentLabel, selectableDepartments } from "../../format/department";
import { useI18n } from "../../i18n/provider";
import { useDepartments } from "../../queries/documents";
import type { Draft } from "../correction-draft";
import type { EinvoiceFacts } from "../preview/einvoice-preview";

export const isXml = (doc: DocumentDetail) => doc.source === "EINVOICE_XML";

/** The stored fields an e-Fatura preview and header show; null for the LLM path. */
export function detailFacts(doc: DocumentDetail): EinvoiceFacts | null {
  if (!isXml(doc)) return null;
  const f = doc.fields;
  return {
    source: doc.source,
    einvoiceProfile: doc.einvoiceProfile,
    einvoiceType: doc.einvoiceType,
    supplierName: doc.supplierName,
    ettn: doc.ettn,
    supplierTaxId: f?.supplierTaxId ?? null,
    invoiceNo: f?.invoiceNo ?? null,
    invoiceDate: f?.invoiceDate ?? null,
    netMinor: f?.netMinor ?? null,
    vatMinor: f?.vatMinor ?? null,
    grossMinor: f?.grossMinor ?? null,
    withheldVatMinor: f?.withheldVatMinor ?? null,
    payableMinor: f?.payableMinor ?? null,
  };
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

/** UNSUPPORTED_CONTENT / PARSE_FAILED on an XML document: why, with the raw code. */
export function XmlCauses({ doc }: { doc: DocumentDetail }) {
  const { t } = useI18n();
  const reason = doc.quarantineReason;
  if (!isXml(doc) || (reason !== "UNSUPPORTED_CONTENT" && reason !== "PARSE_FAILED")) return null;
  const causes = rawCauses(doc, t.documents.einvoice.cause);
  if (causes.length === 0) return null;
  return (
    <ul className="ef-causes" aria-label={t.documents.einvoice.causes}>
      {causes.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the audited cause order is fixed (§11).
        <li key={i}>
          <code>{c}</code>
        </li>
      ))}
    </ul>
  );
}

/** AC15.11 (Q1): an XML document's fields are locked; only its department may change. */
export function XmlDepartmentFix({
  draft,
  saved,
  onDraft,
  onSubmit,
}: {
  draft: Draft;
  saved: Draft;
  onDraft: (d: Draft) => void;
  onSubmit: () => void;
}) {
  const { t } = useI18n();
  const departments = useDepartments();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form id="fix" className="ef-dept" onSubmit={submit} noValidate>
      <p>{t.documents.einvoice.locked}</p>
      <label className="term">
        <span className="t-l">{t.labels.fields.departmentId}</span>
        <select
          className={draft.departmentId !== saved.departmentId ? "fix fix--hand" : "fix"}
          value={draft.departmentId}
          onChange={(e) => onDraft({ ...saved, departmentId: e.target.value })}
        >
          {selectableDepartments(departments.data, saved.departmentId).map((d) => (
            <option key={d.id} value={d.id}>
              {departmentLabel(t, d.name, d.archivedAt !== null)}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}

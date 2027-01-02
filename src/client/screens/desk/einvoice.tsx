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
    currency: doc.currency,
  };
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
    <>
      {/* Outside the form: .ef-dept is one field wide and would break the sentence. */}
      <p>{t.documents.einvoice.locked}</p>
      <form id="fix" className="ef-dept" onSubmit={submit} noValidate>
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
    </>
  );
}

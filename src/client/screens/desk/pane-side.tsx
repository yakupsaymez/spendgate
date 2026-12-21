import type { DeskRow } from "../../../contracts/desk";
import type { DocumentDetail } from "../../api";
import { departmentLabel } from "../../format/department";
import { formatCalendarDate, formatInstant, formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { Code } from "../../ui/marks";
import { AuditTrail } from "../audit-trail";
import { fileSummary } from "../preview/file-preview";
import { SignatureFacts } from "../preview/signature";

/** Right column of the document pane: audit trail and document facts (DESIGN §6.8). */
export function PaneSide({ row, doc }: { row: DeskRow; doc: DocumentDetail }) {
  const { t, lang } = useI18n();
  const p = t.documents.pane;
  const { fields } = doc;
  return (
    <div className="pn-side">
      <AuditTrail audit={doc.audit} />
      <section aria-labelledby="dc-h">
        <h3 id="dc-h">{p.info}</h3>
        <dl className="meta">
          <dt>{p.file}</dt>
          <dd>{doc.fileName}</dd>
          {doc.file && (
            <>
              <dt>{p.fileKind}</dt>
              <dd>{fileSummary(doc.file, lang)}</dd>
              <dt>{p.sha256}</dt>
              <dd>
                <Code>{`${doc.file.sha256.slice(0, 12)}…`}</Code>
              </dd>
            </>
          )}
          <dt>{p.department}</dt>
          <dd>{departmentLabel(t, row.departmentName, row.departmentArchived)}</dd>
          {row.period && (
            <>
              <dt>{p.period}</dt>
              <dd>{formatPeriod(row.period, lang)}</dd>
            </>
          )}
          {fields && (
            <>
              <dt>{t.documents.sheet.supplierTaxId}</dt>
              <dd>
                <Code>{fields.supplierTaxId}</Code>
              </dd>
              <dt>{t.documents.sheet.invoiceNo}</dt>
              <dd>
                <Code>{fields.invoiceNo}</Code>
              </dd>
              <dt>{t.documents.sheet.invoiceDate}</dt>
              <dd>{formatCalendarDate(fields.invoiceDate, lang)}</dd>
            </>
          )}
          <SignatureFacts signature={doc.signature} desk />

          <dt>{p.uploaded}</dt>
          <dd>{formatInstant(row.createdAt, lang)}</dd>
        </dl>
      </section>
    </div>
  );
}

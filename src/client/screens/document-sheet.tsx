import { useState } from "react";
import { canReverse, canSubmit } from "../../domain/budget";
import { canCorrect, canDiscard } from "../../domain/document";
import type { DocumentDetail, Role } from "../api";
import { errorCodeOf } from "../api-error";
import { formatCalendarDate } from "../format/time";
import { useI18n } from "../i18n/provider";
import { useDepartments, useDocument } from "../queries/documents";
import { Button } from "../ui/controls";
import { Cluster, Stack } from "../ui/layout";
import { CorrectedMark, StatusMark } from "../ui/marks";
import { DoneNotice, ErrorNotice, Loading } from "../ui/notice";
import { AuditTrail } from "./audit-trail";
import { CorrectionForm } from "./correction-form";
import { DiscardControl } from "./discard-control";
import { HeaderSum, LinesTable } from "./lines-table";
import { ReverseForm } from "./reverse-form";
import { SubmitSlip } from "./submit-slip";

/** The sheet: what the gate knows about one document and the actions its status allows. */
export function DocumentSheet({
  id,
  role,
  onClose,
}: {
  id: string;
  role: Role;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const detail = useDocument(id);
  const isOperator = role === "OPERATOR";
  // Outcome of the last action; lives here because the action's own control may unmount.
  const [done, setDone] = useState<string | null>(null);

  const back = (
    <div className="only-narrow">
      <Button onClick={onClose}>{t.common.actions.back.label}</Button>
    </div>
  );
  if (detail.isError) {
    return (
      <Stack gap={4}>
        {back}
        <ErrorNotice code={errorCodeOf(detail.error)} />
      </Stack>
    );
  }
  const doc = detail.data;
  if (!doc) return <Loading />;
  const { fields } = doc;

  return (
    <Stack gap={5} className="sheet">
      {back}
      <Stack gap={2} as="header">
        <h2 className="sheet-title">{doc.fileName}</h2>
        <div data-testid="sheet-status">
          <Cluster gap={3}>
            <StatusMark status={doc.status} reason={doc.quarantineReason} />
            {doc.manuallyCorrected && (
              <CorrectedMark>{t.documents.sheet.manuallyCorrected}</CorrectedMark>
            )}
          </Cluster>
        </div>
        {doc.status === "QUARANTINED" && doc.quarantineReason && (
          <p className="reason-note">{t.labels.reason[doc.quarantineReason].note}</p>
        )}
      </Stack>

      {done && <DoneNotice>{done}</DoneNotice>}
      {fields ? <Facts doc={doc} /> : <p className="muted">{t.documents.sheet.noFields}</p>}

      {isOperator && fields && canCorrect(doc) && (
        <CorrectionForm key={doc.audit.length} id={doc.id} fields={fields} onDone={setDone} />
      )}
      {isOperator && doc.status === "EXTRACTED" && (
        <p className="muted">{t.documents.sheet.frozen}</p>
      )}
      {isOperator && (
        <SubmitSlip
          id={doc.id}
          submittable={canSubmit(doc)}
          expired={doc.status === "EXPIRED"}
          netMinor={fields?.netMinor ?? null}
          invoiceDate={fields?.invoiceDate ?? null}
          onDone={setDone}
        />
      )}
      {isOperator && canDiscard(doc) && <DiscardControl id={doc.id} onDone={setDone} />}
      {!isOperator && canReverse(doc) && (
        <ReverseForm id={doc.id} netMinor={fields?.netMinor ?? null} onDone={setDone} />
      )}
      <AuditTrail audit={doc.audit} />
    </Stack>
  );
}

function Facts({ doc }: { doc: DocumentDetail }) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const fields = doc.fields;
  if (!fields) return null;
  const s = t.documents.sheet;
  const department = departments.data?.find((d) => d.id === fields.departmentId)?.name;
  return (
    <Stack gap={4}>
      <dl className="facts">
        <div>
          <dt>{s.department}</dt>
          <dd>{department ?? "—"}</dd>
        </div>
        <div>
          <dt>{s.supplierTaxId}</dt>
          <dd className="figure">{fields.supplierTaxId}</dd>
        </div>
        <div>
          <dt>{s.invoiceNo}</dt>
          <dd className="figure">{fields.invoiceNo}</dd>
        </div>
        <div>
          <dt>{s.invoiceDate}</dt>
          <dd>{formatCalendarDate(fields.invoiceDate, lang)}</dd>
        </div>
      </dl>
      <LinesTable lines={fields.lines} caption={s.lines} />
      <HeaderSum
        net={fields.netMinor}
        vat={fields.vatMinor}
        gross={fields.grossMinor}
        labels={{ title: s.header, net: s.net, vat: s.vat, gross: s.gross }}
      />
    </Stack>
  );
}

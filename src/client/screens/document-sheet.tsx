import { useState } from "react";
import { canReverse, canSubmit } from "../../domain/budget";
import { canCorrect, canDiscard } from "../../domain/document";
import type { DocumentDetail, Role } from "../api";
import { errorCodeOf } from "../api-error";
import { correctionsOfAudit, fieldValue, originalReading } from "../format/fields";
import { formatCalendarDate } from "../format/time";
import { useI18n } from "../i18n/provider";
import { useDepartments, useDocument } from "../queries/documents";
import { Button } from "../ui/controls";
import { Cluster, Stack } from "../ui/layout";
import { CorrectedMark, StatusMark } from "../ui/marks";
import { DoneNotice, ErrorNotice, Loading } from "../ui/notice";
import { CorrectionForm } from "./correction-form";
import { DiscardControl } from "./discard-control";
import { GateChecks, gateChecks } from "./gate-checks";
import { InvoiceBody } from "./invoice-body";
import type { CellMarks } from "./lines-table";
import { ReverseForm } from "./reverse-form";
import { SubmitSlip } from "./submit-slip";

/** Ink and gate marks for one document: corrected cells (Q1) and the checks it fails (M3). */
function useMarks(doc: DocumentDetail | undefined) {
  const { lang } = useI18n();
  const departments = useDepartments();
  const name = (id: string) => departments.data?.find((d) => d.id === id)?.name;
  if (!doc?.fields) return null;
  const original = originalReading(correctionsOfAudit(doc.audit));
  const show = (path: string, v: unknown) => fieldValue(path, v, lang, name);
  const gate =
    doc.status === "QUARANTINED" && doc.quarantineReason === "ARITHMETIC_MISMATCH"
      ? gateChecks(doc.fields, doc.computedLines)
      : null;
  const marks: CellMarks = {
    original: (path, current) => original(path, current, show),
    failing: gate?.failing ?? new Set(),
  };
  return { marks, checks: gate?.checks ?? null, departmentName: name };
}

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
  const { t, lang } = useI18n();
  const detail = useDocument(id);
  const ink = useMarks(detail.data);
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
  const s = t.documents.sheet;
  const editing = isOperator && fields && ink && canCorrect(doc);

  return (
    <Stack gap={5} className="sheet">
      {back}
      <Stack gap={2} as="header">
        <h2 className="sheet-title">{doc.fileName}</h2>
        <div data-testid="sheet-status">
          <Cluster gap={3}>
            <StatusMark status={doc.status} reason={doc.quarantineReason} />
            {doc.manuallyCorrected && <CorrectedMark>{s.manuallyCorrected}</CorrectedMark>}
          </Cluster>
        </div>
        {doc.status === "QUARANTINED" && doc.quarantineReason && (
          <p className="reason-note">{t.labels.reason[doc.quarantineReason].note}</p>
        )}
      </Stack>

      {done && <DoneNotice>{done}</DoneNotice>}
      {!fields && <p className="muted">{s.noFields}</p>}
      {editing && (
        <CorrectionForm
          key={doc.audit.length}
          id={doc.id}
          fields={fields}
          marks={ink.marks}
          checks={ink.checks}
          onDone={setDone}
        />
      )}
      {fields && ink && !editing && (
        <>
          <InvoiceBody
            marks={ink.marks}
            linesCaption={s.lines}
            lines={fields.lines}
            sums={fields}
            cells={[
              {
                label: s.department,
                path: "departmentId",
                raw: fields.departmentId,
                value: ink.departmentName(fields.departmentId) ?? "—",
              },
              {
                label: s.supplierTaxId,
                path: "supplierTaxId",
                raw: fields.supplierTaxId,
                value: fields.supplierTaxId,
                figure: true,
              },
              {
                label: s.invoiceNo,
                path: "invoiceNo",
                raw: fields.invoiceNo,
                value: fields.invoiceNo,
                figure: true,
              },
              {
                label: s.invoiceDate,
                path: "invoiceDate",
                raw: fields.invoiceDate,
                value: formatCalendarDate(fields.invoiceDate, lang),
              },
            ]}
          />
          {ink.checks && <GateChecks checks={ink.checks} />}
        </>
      )}

      {isOperator && doc.status === "EXTRACTED" && <p className="muted">{s.frozen}</p>}
      {isOperator && canDiscard(doc) && <DiscardControl id={doc.id} onDone={setDone} />}
      {!isOperator && canReverse(doc) && (
        <ReverseForm id={doc.id} netMinor={fields?.netMinor ?? null} onDone={setDone} />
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
    </Stack>
  );
}

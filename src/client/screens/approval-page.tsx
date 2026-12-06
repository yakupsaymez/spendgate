import { useEffect, useState } from "react";
import type { ApprovalView } from "../api";
import { errorCodeOf } from "../api-error";
import { fieldValue, originalReading } from "../format/fields";
import { formatMinor } from "../format/money";
import { formatCalendarDate, formatInstant, remainingUntil } from "../format/time";
import { useI18n } from "../i18n/provider";
import { useApproval, useDecide } from "../queries/budget";
import { Button } from "../ui/controls";
import { TearSlip } from "../ui/kocan";
import { Cluster, Stack } from "../ui/layout";
import { CorrectedMark } from "../ui/marks";
import { ErrorNotice, Loading, ProblemNotice } from "../ui/notice";
import { CorrectionHistory } from "./correction-history";
import { InvoiceBody } from "./invoice-body";
import type { CellMarks } from "./lines-table";

/**
 * APPROVER: no account, no session; the single-use token in the URL is the only credential (A1).
 * Shows everything the decision rests on, including manual corrections (Q2).
 */
export function ApprovalScreen({ token }: { token: string }) {
  const { t } = useI18n();
  const view = useApproval(token);
  if (view.isPending) return <Loading />;
  if (view.isError) {
    const code = errorCodeOf(view.error);
    return (
      <section className="approval" aria-label={t.approval.title}>
        <Stack gap={4}>
          <h1>{t.approval.title}</h1>
          {code === "NOT_FOUND" ? (
            <ProblemNotice problem={t.approval.notFound} />
          ) : (
            <ErrorNotice code={code} />
          )}
        </Stack>
      </section>
    );
  }
  return <ApprovalSheet token={token} doc={view.data} />;
}

/** Cosmetic countdown, refreshed every 30 s; the server alone decides expiry (A3). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function ApprovalSheet({ token, doc }: { token: string; doc: ApprovalView }) {
  const { t, lang } = useI18n();
  const decide = useDecide(token);
  const now = useNow();
  const a = t.approval;
  const s = t.documents.sheet;
  const left = remainingUntil(doc.expiresAt, now);
  // Q2: the approver reads corrections off the sheet itself, in ballpoint over the struck reading.
  const original = originalReading(doc.corrections);
  const marks: CellMarks = {
    original: (path, current) =>
      original(path, current, (p, v) => fieldValue(p, v, lang, () => undefined)),
    failing: new Set(),
  };
  const amount = formatMinor(doc.netMinor, lang);
  const decidedNote =
    decide.data === "approve" ? a.approved(amount) : decide.data === "reject" ? a.rejected : "";

  return (
    <section className="approval" aria-label={a.title}>
      <Stack gap={5}>
        <Stack gap={2} as="header">
          <h1>{a.title}</h1>
          <p className="lead">{a.awaiting(doc.departmentName)}</p>
          <p>
            {a.deadline}:{" "}
            <time dateTime={String(doc.expiresAt)}>{formatInstant(doc.expiresAt, lang)}</time> (
            {a.istanbul}), {left ? a.remaining(left.hours, left.minutes) : a.deadlinePassed}
          </p>
          {doc.manuallyCorrected && (
            <CorrectedMark>
              {doc.corrections.length > 0
                ? a.correctedBadge(doc.corrections.length)
                : a.correctedNoHistory}
            </CorrectedMark>
          )}
        </Stack>
        <InvoiceBody
          marks={marks}
          linesCaption={s.lines}
          lines={doc.lines}
          sums={doc}
          cells={[
            {
              label: s.supplierTaxId,
              path: "supplierTaxId",
              raw: doc.supplierTaxId,
              value: doc.supplierTaxId,
              figure: true,
            },
            {
              label: s.invoiceNo,
              path: "invoiceNo",
              raw: doc.invoiceNo,
              value: doc.invoiceNo,
              figure: true,
            },
            {
              label: s.invoiceDate,
              path: "invoiceDate",
              raw: doc.invoiceDate,
              value: doc.invoiceDate ? formatCalendarDate(doc.invoiceDate, lang) : "—",
            },
            { label: t.documents.list.file, value: doc.fileName },
          ]}
        />
        {doc.corrections.length > 0 && <CorrectionHistory corrections={doc.corrections} />}
        <TearSlip title={a.slip} torn={decide.isSuccess} tornNote={decidedNote}>
          <Stack gap={3}>
            <p>{a.singleUse}</p>
            <p>
              {a.approveConsequence(amount)} {a.rejectConsequence}
            </p>
            <Cluster gap={3}>
              <Button
                variant="primary"
                onClick={() => decide.mutate("approve")}
                disabled={decide.isPending}
              >
                {t.common.actions.approve.label}
              </Button>
              <Button
                variant="danger"
                onClick={() => decide.mutate("reject")}
                disabled={decide.isPending}
              >
                {t.common.actions.reject.label}
              </Button>
            </Cluster>
            {decide.isError && <ErrorNotice code={errorCodeOf(decide.error)} />}
          </Stack>
        </TearSlip>
      </Stack>
    </section>
  );
}

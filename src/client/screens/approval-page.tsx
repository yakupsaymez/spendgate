import { useEffect, useState } from "react";
import type { ApprovalView } from "../api";
import { errorCodeOf } from "../api-error";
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
import { HeaderSum, LinesTable } from "./lines-table";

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
        <dl className="facts">
          <div>
            <dt>{s.supplierTaxId}</dt>
            <dd className="figure">{doc.supplierTaxId}</dd>
          </div>
          <div>
            <dt>{s.invoiceNo}</dt>
            <dd className="figure">{doc.invoiceNo}</dd>
          </div>
          <div>
            <dt>{s.invoiceDate}</dt>
            <dd>{doc.invoiceDate ? formatCalendarDate(doc.invoiceDate, lang) : "—"}</dd>
          </div>
          <div>
            <dt>{t.documents.list.file}</dt>
            <dd>{doc.fileName}</dd>
          </div>
        </dl>
        <LinesTable lines={doc.lines} caption={s.lines} />
        <HeaderSum
          net={doc.netMinor}
          vat={doc.vatMinor}
          gross={doc.grossMinor}
          labels={{ title: s.header, net: s.net, vat: s.vat, gross: s.gross }}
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

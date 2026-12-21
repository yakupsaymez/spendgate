import { useState } from "react";
import type { ApprovalView } from "../../api";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import { fieldValue, originalReading } from "../../format/fields";
import { formatMinor } from "../../format/money";
import { formatCalendarDate, formatInstant, remainingUntil } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useApproval, useDecide } from "../../queries/budget";
import { fileHref } from "../../queries/documents";
import { Button } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";
import { CheckGlyph } from "../../ui/glyphs";
import { Amount, Code, HandMark } from "../../ui/marks";
import { ErrorNotice, Loading, ProblemNotice } from "../../ui/notice";
import { type CellMarks, HeaderSum, LinesTable } from "../lines-table";
import { EinvoiceHead } from "../preview/einvoice-preview";
import { FileSplit } from "../preview/file-preview";
import { SignatureFacts, SignatureMark } from "../preview/signature";
import { useNow } from "../use-now";
import { CorrectionHistory } from "./correction-history";

/** 404 (unknown link) and 410 (decided or expired) explain themselves; roles only, never names. */
function Closed({ code }: { code: ErrorCode }) {
  const { t } = useI18n();
  const a = t.approval;
  const title =
    code === "NOT_FOUND" ? a.notFound.title : code === "TOKEN_GONE" ? a.gone.title : a.title;
  return (
    <section className="approval" aria-label={a.title}>
      <h1 id="ap-h">{title}</h1>
      {code === "NOT_FOUND" ? <ProblemNotice problem={a.notFound} /> : <ErrorNotice code={code} />}
    </section>
  );
}

/**
 * APPROVER: no account, no session; the single-use token in the URL is the only credential (A1).
 * No keyboard shortcuts here: a decision is never one key away (DESIGN §7.4).
 */
export function ApprovalScreen({ token }: { token: string }) {
  const view = useApproval(token);
  if (view.isPending) return <Loading />;
  if (view.isError) return <Closed code={errorCodeOf(view.error)} />;
  return <ApprovalSheet token={token} doc={view.data} />;
}

type Decision = "approve" | "reject";

function ApprovalSheet({ token, doc }: { token: string; doc: ApprovalView }) {
  const { t, lang } = useI18n();
  const decide = useDecide(token);
  const now = useNow();
  const [asking, setAsking] = useState<Decision | null>(null);
  const [decidedAt, setDecidedAt] = useState<Date | null>(null);
  const a = t.approval;
  const s = t.documents.sheet;
  const sg = t.documents.einvoice.signature;
  const amount = formatMinor(doc.netMinor, lang);
  const left = remainingUntil(doc.expiresAt, now);
  const original = originalReading(doc.corrections);
  const marks: CellMarks = {
    original: (path, current) =>
      original(path, current, (p, v) => fieldValue(p, v, lang, () => undefined)),
    failing: new Set(),
  };

  if (decide.isError && errorCodeOf(decide.error) === "TOKEN_GONE")
    return <Closed code="TOKEN_GONE" />;
  if (decide.isSuccess && decidedAt) {
    return (
      <section className="approval" aria-label={a.title}>
        <h1 id="ap-h" tabIndex={-1}>
          {a.receipt.title}
        </h1>
        <p className="lead" role="status">
          <CheckGlyph /> {decide.data === "approve" ? a.approved(amount) : a.rejected}
        </p>
        <dl className="meta">
          <dt>{s.invoiceNo}</dt>
          <dd>
            <Code>{doc.invoiceNo}</Code>
          </dd>
          <dt>{a.receipt.at}</dt>
          <dd>
            {formatInstant(decidedAt, lang)} ({a.istanbul})
          </dd>
        </dl>
        <p className="mute">{a.receipt.gone}</p>
      </section>
    );
  }

  const dialog = asking === "approve" ? a.approveDialog : a.rejectDialog;
  return (
    <section className={doc.file ? "approval ap-wide" : "approval"} aria-label={a.title}>
      <FileSplit
        einvoice={doc.source === "EINVOICE_XML" ? doc : null}
        file={doc.file}
        href={doc.file ? fileHref(doc.documentId, token) : null}
        fileName={doc.fileName}
        heading="h2"
      >
        <header className="ap-head">
          <p className="mute">
            {a.awaiting(departmentLabel(t, doc.departmentName, doc.departmentArchived))}
          </p>
          <h1 id="ap-h">
            <Code>{doc.invoiceNo}</Code>
          </h1>
          <EinvoiceHead head={doc} />
          <p className="pn-amt">
            <Amount minor={doc.netMinor} /> <span className="mute">{a.net}</span>
          </p>
          <p>
            {a.deadline}:{" "}
            <time dateTime={String(doc.expiresAt)}>{formatInstant(doc.expiresAt, lang)}</time> (
            {a.istanbul}) · {left ? a.remaining(left.hours, left.minutes) : a.deadlinePassed}
          </p>
          <p className="ap-marks">
            <span className="st">
              <CheckGlyph />
              {a.passed}
            </span>
            <SignatureMark signature={doc.signature} />
            {doc.manuallyCorrected && (
              <HandMark>
                {doc.corrections.length > 0
                  ? a.correctedBadge(doc.corrections.length)
                  : a.correctedNoHistory}
              </HandMark>
            )}
          </p>
          <p>{a.blocked(amount)}</p>
          <fieldset className="ap-acts">
            <legend className="visually-hidden">{a.decision}</legend>
            <Button onClick={() => setAsking("reject")}>{t.common.actions.reject.label}…</Button>
            <Button variant="primary" onClick={() => setAsking("approve")}>
              {t.common.actions.approve.label}…
            </Button>
          </fieldset>
        </header>
        {doc.corrections.length > 0 && <CorrectionHistory corrections={doc.corrections} />}
        <section aria-labelledby="ap-ln">
          <h2 id="ap-ln">{s.lines}</h2>
          <LinesTable lines={doc.lines} caption={s.lines} marks={marks} />
          <HeaderSum values={doc} marks={marks} />
        </section>
        <section aria-labelledby="ap-dc">
          <h2 id="ap-dc">{a.info}</h2>
          <dl className="meta">
            <dt>{s.supplierTaxId}</dt>
            <dd>
              <Code>{doc.supplierTaxId}</Code>
            </dd>
            <dt>{s.invoiceDate}</dt>
            <dd>{doc.invoiceDate ? formatCalendarDate(doc.invoiceDate, lang) : "—"}</dd>
            <dt>{t.documents.pane.file}</dt>
            <dd>{doc.fileName}</dd>
            <SignatureFacts signature={doc.signature} desk={false} />
          </dl>
          {doc.signature && <p className="mute">{`${sg.notSupplierShort} ${sg.noRevocation}`}</p>}
        </section>
      </FileSplit>
      {asking && (
        <ConfirmDialog
          title={dialog.title}
          ok={asking === "approve" ? t.common.actions.approve.label : t.common.actions.reject.label}
          pending={decide.isPending}
          error={decide.isError ? errorCodeOf(decide.error) : null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            decide.mutate(asking, {
              onSuccess: () => {
                setDecidedAt(new Date());
                setAsking(null);
              },
            })
          }
        >
          <p>
            <Code>{doc.invoiceNo}</Code> · {amount}
          </p>
          <p>{asking === "approve" ? a.approveDialog.note(amount) : a.rejectDialog.note}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

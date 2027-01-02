import { type MouseEvent, type ReactNode, useContext } from "react";
import type { ApproverRole } from "../../../contracts/budget";
import { CLOSED_STATUSES, type DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import type { DocumentDetail } from "../../api";
import { departmentLabel } from "../../format/department";
import { correctionsOfAudit } from "../../format/fields";
import { formatMoment } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { clockSuffix } from "../../i18n/tr/suffix";
import { useDocument } from "../../queries/documents";
import { hrefWith } from "../../route";
import { Code } from "../../ui/marks";
import { SvButton, SvStandingNote } from "../../ui/savak";
import { BudgetBar } from "./budget-bar";
import { quarantineHeadingOf } from "./desk-groups";
import { DeskWork, RowActions } from "./row-actions";
import { BlockDetail, DeskFacts, QuarantineWords } from "./row-reasons";

const ROLES: readonly ApproverRole[] = ["PRIMARY", "BACKUP"];
const isClosed = (status: DocumentStatus) =>
  (CLOSED_STATUSES as readonly DocumentStatus[]).includes(status);

/** What only `GET /documents/:id` knows: the signature, the audit trail and the stored file. */
const needsDetail = (row: DeskRow) =>
  row.status === "EXPIRED" ||
  row.source === "EINVOICE_XML" ||
  row.manuallyCorrected ||
  // A PDF's causes are computed from its lines.
  (row.status === "QUARANTINED" && row.quarantineReason === "UNSUPPORTED_CONTENT") ||
  isClosed(row.status);

/**
 * Who the approval went to, and which of them it did not reach (AC29.8). While the links are shown
 * each stands under its own address, so the address lines give way.
 */
function Recipients({ row, addresses }: { row: DeskRow; addresses: boolean }) {
  const { t } = useI18n();
  const d = t.desk.detail;
  const failures = ROLES.flatMap((role) => row.deliveryFailures.filter((f) => f.role === role));
  return (
    <>
      {failures.map((f) => (
        <p key={f.role} className="sv-stop">
          {d.failed[f.role]} {d.failedWhy[f.errorClass]}
        </p>
      ))}
      {(addresses ? ROLES : []).map((role) => {
        // A failed email names the address the link really went to.
        const target = row.resendTargets.find((x) => x.role === role && x.hasLink);
        const address = failures.find((f) => f.role === role)?.recipient ?? target?.recipient;
        return address && <p key={role}>{d.recipient(t.desk.board.roles[role], address)}</p>;
      })}
      <p className="sv-counts">{d.counts}</p>
    </>
  );
}

/** The sentences that come from the document itself. */
function Stored({ row, doc, now }: { row: DeskRow; doc: DocumentDetail; now: Date }) {
  const { t, lang } = useI18n();
  const d = t.desk.detail;
  const moment = (at: string) => formatMoment(at, lang, now);
  const expired = doc.audit.findLast((e) => e.event === "EXPIRED");
  const fields = new Set(correctionsOfAudit(doc.audit).map((c) => c.field)).size;
  const posted = row.closing?.decidedAt;
  const lines: string[] = [];
  if (fields > 0 && !isClosed(row.status) && row.status !== "QUARANTINED") {
    lines.push(d.corrected(fields));
  }
  if (row.status === "EXPIRED") {
    const when = expired && moment(expired.createdAt);
    lines.push(when ? d.expiredAt(when, clockSuffix(when)) : d.expired);
  }
  if (row.status === "POSTED") lines.push(d.posted);
  if (row.status === "REVERSED") {
    lines.push([posted && d.postedAt(moment(posted)), d.kept].filter(Boolean).join(" "));
  }
  if (row.status === "REJECTED") lines.push(d.rejected);
  if (doc.file?.purged) lines.push(d.purged);
  return (
    <>
      {doc.signature?.trust === "TEST" && (
        <p className="sv-test-root">{t.documents.einvoice.signature.testRoot}</p>
      )}
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </>
  );
}

/** The open row: what the Desk answer already says, then what the document adds. */
export function RowDetail({
  row,
  now,
  onOpen,
}: {
  row: DeskRow;
  now: Date;
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const d = t.desk.detail;
  const { rows, envelopes } = useContext(DeskFacts);
  const work = useContext(DeskWork);
  const linked = work?.link?.docId === row.id;
  const wanted = needsDetail(row);
  const doc = useDocument(row.id, { enabled: wanted });
  const closed = isClosed(row.status);
  const checked = !closed && row.status !== "RESERVED" && row.checkCount > 0;
  const ticari = t.documents.einvoice.ticari;

  const retry = () => {
    // The button leaves with the error: the focus goes to the row first.
    document.querySelector<HTMLElement>(`[data-row="${row.id}"]`)?.focus();
    void doc.refetch();
  };
  const open = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen(row.id);
  };
  let stored: ReactNode = null;
  if (wanted && doc.data) stored = <Stored row={row} doc={doc.data} now={now} />;
  else if (wanted && doc.isError) {
    stored = (
      <div className="sv-detail-error">
        <p className="sv-stop" role="alert">
          {d.notLoaded}
        </p>
        <SvButton onClick={retry}>{d.retry}</SvButton>
      </div>
    );
  } else if (wanted) stored = <p className="sv-soft">{d.loading}</p>;

  return (
    <div className="sv-detail">
      {row.quarantineReason && row.status === "QUARANTINED" && (
        <h4>{quarantineHeadingOf(row, t)}</h4>
      )}
      <p className="sv-facts">
        {row.supplierTaxId && (
          <span>
            {row.supplierTaxId.length > 10 ? d.personalId : d.taxId}{" "}
            <Code>{row.supplierTaxId}</Code>
          </span>
        )}
        <span className="sv-facts-where">
          {departmentLabel(t, row.departmentName, row.departmentArchived)}
          {row.invoiceNo && (
            <>
              {" · "}
              <Code>{row.invoiceNo}</Code>
            </>
          )}
        </span>
        {checked && <span>{d.checks(row.checkCount - row.failingCount, row.checkCount)}</span>}
      </p>
      {row.einvoiceProfile === "TICARIFATURA" && !closed && (
        <SvStandingNote lines={[ticari.answer, ticari.untracked]} />
      )}
      {row.status === "RESERVED" && <Recipients row={row} addresses={!linked} />}
      {row.status === "RESERVED" && work?.lostId === row.id && <p>{t.desk.ask.lost}</p>}
      <QuarantineWords row={row} doc={doc.data} />
      {stored}
      <BlockDetail row={row} envelopes={envelopes} />
      <BudgetBar row={row} rows={rows} />
      <RowActions
        row={row}
        open={
          <a className="sv-link" href={hrefWith({ doc: row.id, open: "1" })} onClick={open}>
            {t.desk.board.open}
          </a>
        }
      />
    </div>
  );
}

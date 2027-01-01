import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import { formatMinor } from "../../format/money";
import { formatMoment, formatPeriod, remainingUntil } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { type Decision, useApproval, useDecide } from "../../queries/budget";
import { fileHref } from "../../queries/documents";
import { SvButton, SvMark, SvMoney, SvPage, SvStandingNote } from "../../ui/savak";
import { useNow } from "../use-now";
import { Checks, CorrectionHistory } from "./correction-history";
import { DecisionArea, isUnanswered } from "./decision";
import { Facts, Items, Summary } from "./document-details";
import {
  type DeadCode,
  deadCode,
  InvoiceLink,
  InvoicePane,
  opensTab,
  opensWithPage,
} from "./invoice-pane";
import { Receipt } from "./receipt";

type View = ReturnType<typeof useApproval>;

/**
 * APPROVER: no account, no session; the single-use token in the URL is the only credential (A1).
 * Every state is drawn in the same region, so the page keeps its name from loading to receipt.
 */
export function ApprovalScreen({ token }: { token: string }) {
  const { t } = useI18n();
  const view = useApproval(token);
  const code = view.isError ? errorCodeOf(view.error) : null;
  return (
    <SvPage title={t.approval.title}>
      <section className="sv-ap" aria-label={t.approval.title}>
        {view.data ? (
          <ApprovalSheet token={token} doc={view.data} view={view} />
        ) : code === "NOT_FOUND" || code === "TOKEN_GONE" ? (
          <DeadLink code={code} />
        ) : (
          <Opening view={view} />
        )}
      </section>
    </SvPage>
  );
}

/** Loading, or not loaded with one more try (K4). */
function Opening({ view }: { view: View }) {
  const { t } = useI18n();
  const a = t.approval;
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);

  // The button leaves the page while the server is asked and loses the focus: give it back.
  useEffect(() => {
    if (!view.isError || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [view.isError]);

  const onRetry = () => {
    pressed.current = true;
    view.refetch();
  };

  return (
    <div className="sv-ap-short">
      <div className="sv-ap-short-row">
        {view.isError ? (
          <>
            <p className="sv-stop" role="alert">
              {errorCodeOf(view.error) === "RATE_LIMITED" ? a.tooMany : a.notLoaded}
            </p>
            <SvButton ref={button} onClick={onRetry}>
              {t.common.actions.retry.label}
            </SvButton>
          </>
        ) : (
          <p className="sv-soft" role="status">
            {a.loading}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * 410 (renewed, decided or expired: one text, AC27.10) and 404 (no such link). `focus` when it takes
 * the place of a question the approver was answering.
 */
function DeadLink({ code, focus = false }: { code: DeadCode; focus?: boolean }) {
  const { t } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  const words = code === "NOT_FOUND" ? t.approval.notFound : t.approval.gone;
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  return (
    <div className="sv-ap-short">
      <h1 ref={title} tabIndex={-1}>
        {words.title}
      </h1>
      <p>{words.what}</p>
      <p>{words.fix}</p>
    </div>
  );
}

const URGENT_HOURS = 12;

/** The width from which approver.css lays the page out for more than a phone. */
const wide = () => window.matchMedia("(min-width: 768px)");
const onTurn = (changed: () => void) => {
  const query = wide();
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const usePhone = () => !useSyncExternalStore(onTurn, () => wide().matches);

type SheetProps = { token: string; doc: ApprovalView; view: View };

/** `view` stays to be asked again about the link; the page keeps `doc` whatever it answers. */
function ApprovalSheet({ token, doc, view }: SheetProps) {
  const { t, lang } = useI18n();
  const phone = usePhone();
  const decide = useDecide(token);
  const [asking, setAsking] = useState<Decision | null>(null);
  const now = useNow();
  const left = remainingUntil(doc.expiresAt, now);
  const [open, setOpen] = useState(() => left !== null && opensWithPage(doc));
  const pane = useRef<HTMLElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const lost = useRef<HTMLElement>(null);
  const a = t.approval;

  // The focus follows the invoice in, and goes back to its link. On the phone the page behind was
  // not scrolled and is not now; a question the invoice covered takes the focus itself.
  const onShow = () => {
    flushSync(() => setOpen(true));
    pane.current?.focus();
  };
  const onClose = () => {
    flushSync(() => setOpen(false));
    if (!phone || asking === null) show.current?.focus({ preventScroll: phone });
  };

  if (decide.isSuccess) return <Receipt doc={doc} decided={decide.data} now={now} />;
  const refused = decide.isError ? errorCodeOf(decide.error) : null;
  if (refused === "NOT_FOUND" || refused === "TOKEN_GONE") return <DeadLink code={refused} focus />;

  // K3, C-10: a decision on its way is waited for, one without an answer may have been recorded; the
  // server alone says whether it was in time (A3). Everything the window's end closes reads this.
  const expired = left === null && !decide.isPending && !isUnanswered(refused);
  const department = departmentLabel(t, doc.departmentName, doc.departmentArchived);
  const money = (minor: number | null) => formatMinor(minor, lang);
  const urgent = left === null || left.hours < URGENT_HOURS ? " sv-ap-left--urgent" : "";
  const href = fileHref(doc.documentId, token);
  const tab = opensTab(doc, phone);
  // A screen turned to a phone's width keeps `open`: turned back, the PDF is in its pane again.
  const shown = open && !tab;
  const covered = shown && !expired;
  return (
    <div className={`sv-ap-sheet${shown ? " sv-ap-sheet--open" : ""}`}>
      <div className="sv-ap-top">
        <div className="sv-ap-who">
          <p className="sv-ap-state">
            <SvMark kind="pending" framed />
            {a.awaiting}
            <span className="sv-soft">
              {a.budgetOf(department, formatPeriod(doc.period, lang))}
            </span>
          </p>
          <h1>{doc.supplierName ?? doc.invoiceNo}</h1>
          <p className="sv-ap-until">
            <span>
              {a.deadline}{" "}
              <time dateTime={doc.expiresAt}>{formatMoment(doc.expiresAt, lang, now)}</time> (
              {a.istanbul})
            </span>
            {/* Hidden once the window has ended, not removed: nothing may move (AC27.9). */}
            <span className={`sv-ap-left${urgent}${left ? "" : " sv-ap-left--gone"}`}>
              {a.remaining(left?.hours ?? 0, left?.minutes ?? 0)}
            </span>
          </p>
          {doc.einvoiceProfile === "TICARIFATURA" && (
            <SvStandingNote
              lines={[t.documents.einvoice.ticari.answer, t.documents.einvoice.ticari.untracked]}
            />
          )}
        </div>
        <div className="sv-ap-act">
          <div className="sv-ap-amount">
            <p>{a.amount}</p>
            <p>
              <SvMoney minor={doc.netMinor} unit />
            </p>
            <p>{a.withVat(money(doc.grossMinor), money(doc.vatMinor))}</p>
            {(doc.withheldVatMinor ?? 0) !== 0 && (
              <p>{a.withheld(money(doc.withheldVatMinor), money(doc.payableMinor))}</p>
            )}
          </div>
          <DecisionArea
            decide={decide}
            asking={asking}
            setAsking={setAsking}
            amount={money(doc.netMinor)}
            role={doc.approverRole}
            expired={expired}
            lost={lost}
            place={!phone ? "page" : covered ? "covered" : "sheet"}
            summary={<Summary doc={doc} />}
          />
        </div>
      </div>
      {shown &&
        doc.file &&
        (expired ? (
          // Its column stays, or the lines beside it would break elsewhere (ADR-0028 §3).
          <div className="sv-ap-pane-gone" />
        ) : (
          <InvoicePane
            ref={pane}
            doc={doc}
            file={doc.file}
            href={href}
            onClose={onClose}
            dead={deadCode(view.error)}
            onCheck={async () => deadCode((await view.refetch()).error)}
            lost={lost}
            phone={phone}
          />
        ))}
      <div className="sv-ap-body">
        <Checks doc={doc} />
        <CorrectionHistory doc={doc} now={now} phone={phone} />
        <Items doc={doc}>
          <InvoiceLink
            ref={show}
            file={doc.file}
            closed={!shown && !expired}
            tab={tab ? href : null}
            onShow={onShow}
            lost={lost}
          />
        </Items>
        <Facts doc={doc} />
      </div>
    </div>
  );
}

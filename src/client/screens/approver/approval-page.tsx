import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import {
  formatMinor,
  formatMinorPlain,
  formatQuantityMilli,
  formatVatRate,
  formatWithholding,
} from "../../format/money";
import { formatCalendarDate, formatMoment, formatPeriod, remainingUntil } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { type Decision, useApproval, useDecide } from "../../queries/budget";
import { fileHref } from "../../queries/documents";
import { SvButton, SvMark, SvMoney, SvPage, SvStandingNote } from "../../ui/savak";
import { fileSummary } from "../preview/file-preview";
import { useNow } from "../use-now";
import { Checks, CorrectionHistory } from "./correction-history";
import { DecisionArea, isUnanswered } from "./decision";
import { InvoiceLink, InvoicePane, opensWithPage } from "./invoice-pane";
import { Receipt } from "./receipt";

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
          <ApprovalSheet token={token} doc={view.data} />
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
function Opening({ view }: { view: ReturnType<typeof useApproval> }) {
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
function DeadLink({ code, focus = false }: { code: "NOT_FOUND" | "TOKEN_GONE"; focus?: boolean }) {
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

function ApprovalSheet({ token, doc }: { token: string; doc: ApprovalView }) {
  const { t, lang } = useI18n();
  const decide = useDecide(token);
  const [asking, setAsking] = useState<Decision | null>(null);
  const now = useNow();
  const left = remainingUntil(doc.expiresAt, now);
  const [open, setOpen] = useState(() => left !== null && opensWithPage(doc));
  const pane = useRef<HTMLElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const lost = useRef<HTMLElement>(null);
  const a = t.approval;

  // The focus follows the invoice in, and goes back to its link.
  const onShow = () => {
    flushSync(() => setOpen(true));
    pane.current?.focus();
  };
  const onClose = () => {
    flushSync(() => setOpen(false));
    show.current?.focus();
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
  return (
    <div className={`sv-ap-sheet${open ? " sv-ap-sheet--open" : ""}`}>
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
          />
        </div>
      </div>
      {open &&
        doc.file &&
        (expired ? (
          // Its column stays, or the lines beside it would break elsewhere (ADR-0028 §3).
          <div className="sv-ap-pane-gone" />
        ) : (
          <InvoicePane
            ref={pane}
            doc={doc}
            file={doc.file}
            href={fileHref(doc.documentId, token)}
            onClose={onClose}
            lost={lost}
          />
        ))}
      <div className="sv-ap-body">
        <Checks doc={doc} />
        <CorrectionHistory doc={doc} now={now} />
        <Items doc={doc}>
          <InvoiceLink
            ref={show}
            file={doc.file}
            closed={!open && !expired}
            onShow={onShow}
            lost={lost}
          />
        </Items>
        <Facts doc={doc} />
      </div>
    </div>
  );
}

function Items({ doc, children }: { doc: ApprovalView; children: ReactNode }) {
  const { t, lang } = useI18n();
  const i = t.approval.items;
  const plain = (minor: number) => formatMinorPlain(minor, lang);
  const under = (line: ApprovalView["lines"][number]) =>
    [
      `${formatQuantityMilli(line.quantityMilli, lang)} × ${plain(line.unitPriceMinor)}`,
      line.discountMinor !== 0 && i.discount(plain(line.discountMinor)),
      i.vat(formatVatRate(line.vatRate, lang)),
      line.withholdingTenths !== 0 && i.withholding(formatWithholding(line.withholdingTenths)),
    ]
      .filter(Boolean)
      .join(" · ");
  const discount = doc.documentDiscountMinor ?? 0;
  const totals = [{ label: i.netTotal, sign: "", minor: doc.netMinor }];
  if (discount !== 0) {
    const lineTotal = doc.lines.reduce((sum, line) => sum + line.netMinor, 0);
    totals.unshift(
      { label: i.lineTotal, sign: "", minor: lineTotal },
      { label: i.documentDiscount, sign: "− ", minor: discount },
    );
  }
  return (
    <div>
      <div className="sv-ap-items-title">
        <h2>{i.title}</h2>
        {children}
      </div>
      <table className="sv-ap-table sv-ap-table--items" aria-label={i.title}>
        <thead>
          <tr>
            <th scope="col">{i.item}</th>
            <th scope="col">{i.net}</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((line, n) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a stored document's lines never change.
            <tr key={n}>
              <td>
                {line.description} <span className="sv-ap-under">{under(line)}</span>
              </td>
              <td>
                <SvMoney minor={line.netMinor} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {totals.map(({ label, sign, minor }) => (
            <tr key={label}>
              <td>{label}</td>
              <td>
                {sign}
                <SvMoney minor={minor} />
              </td>
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}

/** Where the values came from: an e-Fatura's scenario and type, or the file that was read. */
function sourceOf(doc: ApprovalView, t: Dictionary, lang: Lang): string {
  const f = t.approval.facts;
  if (doc.source === "EINVOICE_XML") {
    const profile = f.profiles[doc.einvoiceProfile as keyof typeof f.profiles];
    const type = f.types[doc.einvoiceType as keyof typeof f.types];
    return [f.einvoice, profile, type].filter(Boolean).join(" · ");
  }
  if (!doc.file) return (doc.fileName.split(".").at(-1) ?? "").toUpperCase();
  const summary = fileSummary(doc.file, lang);
  return doc.file.purged ? (summary.split(" · ")[0] ?? summary) : summary;
}

/** A person's number has 11 digits, a company's 10; a masked one keeps its length. */
const isPerson = (id: string | null) => id?.length === 11;

function Facts({ doc }: { doc: ApprovalView }) {
  const { t, lang } = useI18n();
  const f = t.approval.facts;
  const s = t.documents.einvoice.signature;
  const { signature } = doc;
  const signer = signature?.signerId ?? null;
  const facts = [
    // Without a supplier name the number is the page's heading.
    { label: f.invoiceNo, value: doc.supplierName && doc.invoiceNo, code: true },
    {
      label: isPerson(doc.supplierTaxId) ? f.tckn : f.vkn,
      value: doc.supplierTaxId ?? "—",
      code: true,
    },
    {
      label: f.invoiceDate,
      value: doc.invoiceDate ? formatCalendarDate(doc.invoiceDate, lang) : "—",
    },
    { label: f.source, value: sourceOf(doc, t, lang) },
    { label: f.signer, value: signature?.signerName },
    { label: isPerson(signer) ? f.signerTckn : f.signerVkn, value: signer, code: true },
  ];
  return (
    <>
      <dl className="sv-ap-facts">
        {facts.map(
          ({ label, value, code }) =>
            value && (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd className={code ? "sv-code" : undefined}>{value}</dd>
              </Fragment>
            ),
        )}
      </dl>
      {signature && <p className="sv-ap-fine">{`${s.notSupplierShort} ${s.noRevocation}`}</p>}
    </>
  );
}

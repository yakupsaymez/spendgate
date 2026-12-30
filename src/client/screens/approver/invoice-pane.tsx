import { type RefObject, useState } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { formatCalendarDate } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { SvButton, SvMoney, SvStandingNote } from "../../ui/savak";
import { fileSummary, tabHref } from "../preview/file-preview";
import { type LostFocus, useLostFocus } from "./decision";
import { Zoomed } from "./zoomed-picture";

/** ADR-0028 §5: with room beside the page a PDF or a picture is there at once, an e-Fatura never. */
export const opensWithPage = ({ file }: ApprovalView): boolean =>
  file !== null &&
  !file.purged &&
  file.mime !== "application/xml" &&
  window.matchMedia("(min-width: 1200px)").matches;

/** Beside the items' title: what opens the invoice, or one sentence on why nothing does (AC27.2). */
export function InvoiceLink({
  file,
  closed,
  ...link
}: ShowProps & { file: ApprovalView["file"]; closed: boolean }) {
  const i = useI18n().t.approval.invoice;
  if (!file || file.purged)
    return <p className="sv-ap-no-file">{file ? i.removed : i.neverStored}</p>;
  return closed ? <ShowButton {...link} /> : null;
}

type ShowProps = {
  onShow: () => void;
  lost: LostFocus;
  ref: RefObject<HTMLButtonElement | null>;
};

/** A component of its own, so that it leaves with the button and can say where the focus was. */
function ShowButton({ onShow, lost, ref }: ShowProps) {
  useLostFocus(ref, lost);
  return (
    <button ref={ref} type="button" className="sv-link" onClick={onShow}>
      {useI18n().t.approval.invoice.show}
    </button>
  );
}

/**
 * The invoice itself (docs/DESIGN.md §8.7): the browser shows a PDF, a picture opens fitted to the
 * pane, and an e-Fatura is its stored fields; its XML is never rendered (ADR-0010 §13).
 */
export function InvoicePane({
  doc,
  file,
  href,
  onClose,
  lost,
  ref,
}: {
  doc: ApprovalView;
  file: NonNullable<ApprovalView["file"]>;
  href: string;
  onClose: () => void;
  lost: LostFocus;
  ref: RefObject<HTMLElement | null>;
}) {
  useLostFocus(ref, lost);
  const { t, lang } = useI18n();
  const a = t.approval;
  const xml = file.mime === "application/xml";
  const [attempt, setAttempt] = useState(0);
  // The button leaves with the failed file, so its focus goes to the pane.
  const onRetry = () => {
    flushSync(() => setAttempt((n) => n + 1));
    ref.current?.focus();
  };
  return (
    <section ref={ref} tabIndex={-1} className="sv-ap-pane" aria-labelledby="sv-ap-pane-h">
      <div className="sv-ap-pane-title">
        <h2 id="sv-ap-pane-h">{a.invoice.title}</h2>
        <span className="sv-soft">{xml ? a.facts.einvoice : fileSummary(file, lang)}</span>
        <SvButton size="small" tone="light" onClick={onClose}>
          {t.common.actions.close.label}
        </SvButton>
      </div>
      {xml ? (
        <Fields doc={doc} href={href} />
      ) : file.mime === "application/pdf" ? (
        <Pdf key={attempt} href={href} name={doc.fileName} onRetry={onRetry} />
      ) : (
        <Picture
          key={attempt}
          href={href}
          name={doc.fileName}
          onRetry={onRetry}
          onLeave={() => ref.current?.focus()}
        />
      )}
    </section>
  );
}

type StoredProps = { href: string; name: string; onRetry: () => void };

function NotLoaded({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="sv-ap-short-row">
      <p className="sv-stop" role="alert">
        {t.approval.notLoaded}
      </p>
      <SvButton onClick={onRetry}>{t.common.actions.retry.label}</SvButton>
    </div>
  );
}

/**
 * The browser draws what is inside the object only when it cannot show the PDF: it has no viewer, or
 * it has one and the file did not come.
 */
function Pdf({ href, name, onRetry }: StoredProps) {
  const { t, lang } = useI18n();
  const v = t.documents.preview;
  return (
    <div className="sv-ap-frame sv-ap-frame--pdf">
      <object data={href} type="application/pdf" aria-label={name}>
        <div className="sv-ap-instead">
          {navigator.pdfViewerEnabled ? (
            <NotLoaded onRetry={onRetry} />
          ) : (
            <>
              <p>{v.cannotRender}</p>
              <a
                className="sv-link"
                href={tabHref(href, lang)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {v.openNewTab}
              </a>
            </>
          )}
        </div>
      </object>
    </div>
  );
}

/** `onLeave`: the file did not come, and the focus stood on what goes with it. */
function Picture({ href, name, onRetry, onLeave }: StoredProps & { onLeave: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <NotLoaded onRetry={onRetry} />;
  const onFail = (focused: boolean) => {
    flushSync(() => setFailed(true));
    if (focused) onLeave();
  };
  return <Zoomed href={href} name={name} onFail={onFail} />;
}

/** AC16.3: the stored fields as text, and the raw file only as a download. */
function Fields({ doc, href }: { doc: ApprovalView; href: string }) {
  const { t, lang } = useI18n();
  const e = t.documents.einvoice;
  const p = e.preview;
  const code = (value: string | null) => <span className="sv-code">{value ?? "—"}</span>;
  const rows = [
    {
      label: p.supplier,
      value: (
        <>
          {doc.supplierName ?? "—"} · {code(doc.supplierTaxId)}
        </>
      ),
    },
    { label: p.invoiceNo, value: code(doc.invoiceNo) },
    {
      label: p.invoiceDate,
      value: doc.invoiceDate ? formatCalendarDate(doc.invoiceDate, lang) : "—",
    },
    { label: p.ettn, value: code(doc.ettn) },
    { label: p.net, value: <SvMoney minor={doc.netMinor} /> },
    { label: p.vat, value: <SvMoney minor={doc.vatMinor} /> },
    { label: t.approval.invoice.gross, value: <SvMoney minor={doc.grossMinor} /> },
  ];
  if ((doc.withheldVatMinor ?? 0) !== 0)
    rows.push({ label: p.payable, value: <SvMoney minor={doc.payableMinor} /> });
  return (
    <>
      {doc.einvoiceProfile === "TICARIFATURA" && (
        <SvStandingNote lines={[e.ticari.answer, e.ticari.untracked]} />
      )}
      <dl className="sv-ap-fields">
        {rows.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <a className="sv-link" href={href} download={doc.fileName}>
        {e.download}
      </a>
    </>
  );
}

import { type RefObject, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatCalendarDate } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { SvButton, SvMoney, SvStandingNote } from "../../ui/savak";
import { fileSummary, tabHref } from "../preview/file-preview";
import { type LostFocus, useLostFocus, useRootClass } from "./decision";
import { Zoomed } from "./zoomed-picture";

/** ADR-0028 §5: with room beside the page a PDF or a picture is there at once, an e-Fatura never. */
export const opensWithPage = ({ file }: ApprovalView): boolean =>
  file !== null &&
  !file.purged &&
  file.mime !== "application/xml" &&
  window.matchMedia("(min-width: 1200px)").matches;

/** AC28.5: on the phone a PDF has no pane; the browser shows it in a tab of its own. */
export const opensTab = ({ file }: ApprovalView, phone: boolean): boolean =>
  phone && file?.mime === "application/pdf";

/**
 * Beside the items' title: what opens the invoice, or one sentence on why nothing does (AC27.2).
 * `tab`: the address it opens in a tab of its own.
 */
export function InvoiceLink({
  file,
  closed,
  tab,
  ...link
}: ShowProps & { file: ApprovalView["file"]; closed: boolean; tab: string | null }) {
  const i = useI18n().t.approval.invoice;
  if (!file || file.purged)
    return <p className="sv-ap-no-file">{file ? i.removed : i.neverStored}</p>;
  if (tab !== null) return <TabLink href={closed ? tab : null} lost={link.lost} />;
  return closed ? <ShowButton {...link} /> : null;
}

/** Without `href` the window has ended: the link leaves, the place of its words stays (AC27.9). */
function TabLink({ href, lost }: { href: string | null; lost: LostFocus }) {
  const i = useI18n().t.approval.invoice;
  const id = useId();
  return (
    <span className={`sv-ap-tab${href === null ? " sv-ap-tab--gone" : ""}`}>
      {href === null ? (
        <span className="sv-link">{i.show}</span>
      ) : (
        <OpenTab href={href} lost={lost} describedBy={id} />
      )}
      <span id={id} className="sv-soft">
        {i.inNewTab}
      </span>
    </span>
  );
}

/** A component of its own for the same reason as `ShowButton`. */
function OpenTab(props: { href: string; lost: LostFocus; describedBy: string }) {
  const { t, lang } = useI18n();
  const link = useRef<HTMLAnchorElement>(null);
  useLostFocus(link, props.lost);
  return (
    <a
      ref={link}
      className="sv-link"
      href={tabHref(props.href, lang)}
      target="_blank"
      rel="noopener noreferrer"
      aria-describedby={props.describedBy}
    >
      {t.approval.invoice.show}
    </a>
  );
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

/** The link no longer opens the page: renewed, decided or expired, or no such link. */
export type DeadCode = "TOKEN_GONE" | "NOT_FOUND";
export const deadCode = (error: unknown): DeadCode | null => {
  const code = error ? errorCodeOf(error) : null;
  return code === "TOKEN_GONE" || code === "NOT_FOUND" ? code : null;
};
/** `dead`: known already. `onCheck` asks the server once. */
type LinkProps = { dead: DeadCode | null; onCheck: () => Promise<DeadCode | null> };

/**
 * The invoice itself (docs/DESIGN.md §8.7): the browser shows a PDF, a picture opens fitted to the
 * pane, and an e-Fatura is its stored fields; its XML is never rendered (ADR-0010 §13). On the phone
 * it covers the screen (§10.6): the page behind is hidden and keeps the place it was scrolled to.
 */
export function InvoicePane({
  doc,
  file,
  href,
  onClose,
  lost,
  phone,
  ref,
  ...link
}: LinkProps & {
  doc: ApprovalView;
  file: NonNullable<ApprovalView["file"]>;
  href: string;
  onClose: () => void;
  lost: LostFocus;
  phone: boolean;
  ref: RefObject<HTMLElement | null>;
}) {
  useLostFocus(ref, lost);
  useRootClass("sv-ap-shows", phone);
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
          {...link}
          href={href}
          name={doc.fileName}
          phone={phone}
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

/**
 * An image does not say why it failed, so the link is asked about once before the page says it. A
 * link that has gone has the words of its own page and no other try (AC28.3). `onLeave`: the file did
 * not come, and the focus stood on what goes with it.
 */
function Picture({
  href,
  name,
  phone,
  dead,
  onCheck,
  onRetry,
  onLeave,
}: StoredProps & LinkProps & { phone: boolean; onLeave: () => void }) {
  const [failed, setFailed] = useState<DeadCode | "FILE" | null>(dead);
  if (failed === "FILE") return <NotLoaded onRetry={onRetry} />;
  if (failed) return <GoneLink code={failed} />;
  const onFail = async (focused: () => boolean) => {
    const code = (await onCheck()) ?? "FILE";
    const leaves = focused();
    flushSync(() => setFailed(code));
    if (leaves) onLeave();
  };
  return <Zoomed href={href} name={name} phone={phone} onFail={onFail} />;
}

function GoneLink({ code }: { code: DeadCode }) {
  const { t } = useI18n();
  const words = code === "NOT_FOUND" ? t.approval.notFound : t.approval.gone;
  return (
    <div className="sv-ap-gone" role="alert">
      <h3>{words.title}</h3>
      <p>{words.what}</p>
      <p>{words.fix}</p>
    </div>
  );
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

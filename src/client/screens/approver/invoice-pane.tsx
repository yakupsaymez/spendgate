import { type PointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { formatCalendarDate } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { SvButton, SvMoney, SvStandingNote } from "../../ui/savak";
import { fileSummary } from "../preview/file-preview";
import { type LostFocus, useLostFocus } from "./decision";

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
  const v = useI18n().t.documents.preview;
  return (
    <div className="sv-ap-frame sv-ap-frame--pdf">
      <object data={href} type="application/pdf" aria-label={name}>
        <div className="sv-ap-instead">
          {navigator.pdfViewerEnabled ? (
            <NotLoaded onRetry={onRetry} />
          ) : (
            <>
              <p>{v.cannotRender}</p>
              <a className="sv-link" href={href} target="_blank" rel="noopener noreferrer">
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

/** Per cent of the fitted picture (ADR-0028 §5); each has its class in approver.css. */
const STEPS = [100, 125, 150, 200, 250, 300, 400] as const;
/** How far the wheel turns for one step: a notch is always enough, a trackpad's events add up. */
const NOTCH = 30;
const LINE = 16;

function Zoomed({
  href,
  name,
  onFail,
}: {
  href: string;
  name: string;
  onFail: (focused: boolean) => void;
}) {
  const { t } = useI18n();
  const z = t.approval.invoice.zoom;
  const [step, setStep] = useState(0);
  // The same number for the wheel's listener, which is added once.
  const now = useRef(0);
  const tools = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const image = useRef<HTMLImageElement>(null);
  // The mouse that drags and where it was last. Never a finger: the browser scrolls for that.
  const held = useRef<{ id: number; x: number; y: number } | null>(null);

  const show = useCallback((next: number) => {
    now.current = next;
    // Drawn at once: what follows measures the new size, and so does a second event of this frame.
    flushSync(() => setStep(next));
  }, []);

  /** One step; the place of the picture under `point` stays there as far as the window scrolls. */
  const zoom = useCallback(
    (by: 1 | -1, point?: { x: number; y: number }) => {
      const [box, img, next] = [frame.current, image.current, now.current + by];
      if (!box || !img || next < 0 || next >= STEPS.length) return;
      const view = box.getBoundingClientRect();
      const x = point?.x ?? view.left + view.width / 2;
      const y = point?.y ?? view.top + view.height / 2;
      const old = img.getBoundingClientRect();
      show(next);
      const drawn = img.getBoundingClientRect();
      box.scrollLeft += drawn.left + ((x - old.left) / old.width) * drawn.width - x;
      // Until the file comes the picture has no height, and no place to keep.
      if (old.height > 0)
        box.scrollTop += drawn.top + ((y - old.top) / old.height) * drawn.height - y;
    },
    [show],
  );

  const fit = () => {
    if (step === 0) return;
    show(0);
    frame.current?.scrollTo(0, 0);
  };

  // React listens to the wheel passively, and a passive listener cannot stop the browser's own zoom.
  useEffect(() => {
    const box = frame.current;
    let turned = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const far = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1);
      const delta = Math.max(-NOTCH, Math.min(NOTCH, far));
      turned = turned * delta < 0 ? delta : turned + delta;
      if (Math.abs(turned) < NOTCH) return;
      zoom(turned < 0 ? 1 : -1, { x: event.clientX, y: event.clientY });
      turned = 0;
    };
    box?.addEventListener("wheel", onWheel, { passive: false });
    return () => box?.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const onHold = (event: PointerEvent<HTMLImageElement>) => {
    if (step === 0 || event.button !== 0 || event.pointerType !== "mouse") return;
    // Until the button is let go, also outside the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onDrag = (event: PointerEvent<HTMLImageElement>) => {
    const last = held.current;
    // The browser captures a finger by itself, so the capture alone does not say that `onHold` began.
    if (last?.id !== event.pointerId || !event.currentTarget.hasPointerCapture(last.id)) return;
    frame.current?.scrollBy(last.x - event.clientX, last.y - event.clientY);
    held.current = { id: last.id, x: event.clientX, y: event.clientY };
  };

  const least = step === 0;
  return (
    <>
      <div ref={tools} className="sv-ap-zoom">
        <SvButton
          size="tool"
          tone="light"
          aria-label={z.out}
          aria-disabled={least}
          onClick={() => zoom(-1)}
        >
          −
        </SvButton>
        <span aria-live="polite">{z.level(STEPS[step] ?? STEPS[0])}</span>
        <SvButton
          size="tool"
          tone="light"
          aria-label={z.in}
          aria-disabled={step === STEPS.length - 1}
          onClick={() => zoom(1)}
        >
          +
        </SvButton>
        <SvButton size="tool" tone="light" aria-disabled={least} onClick={fit}>
          {z.fit}
        </SvButton>
      </div>
      <section
        ref={frame}
        className="sv-ap-frame sv-ap-frame--picture"
        aria-label={z.window}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
        tabIndex={0}
      >
        <img
          ref={image}
          className={`sv-ap-at-${STEPS[step]}`}
          src={href}
          alt={t.documents.preview.imageAlt(name)}
          draggable={false}
          onPointerDown={onHold}
          onPointerMove={onDrag}
          onError={() => {
            const at = document.activeElement;
            onFail(at === frame.current || tools.current?.contains(at) === true);
          }}
        />
      </section>
    </>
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

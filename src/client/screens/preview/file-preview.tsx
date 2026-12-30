import "./preview.css";
import type { ReactNode } from "react";
import type { DocumentDetail } from "../../api";
import { useI18n } from "../../i18n/provider";
import { type EinvoiceFacts, EinvoicePreview } from "./einvoice-preview";

export type StoredFileInfo = DocumentDetail["file"];

const KIND = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "application/xml": "XML",
} as const;

/** "PDF · 214 KB" in the reader's language; sizes are display only, never money. */
export function fileSummary(file: NonNullable<StoredFileInfo>, lang: string): string {
  const kb = file.sizeBytes / 1024;
  const size =
    kb < 1024
      ? `${new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(Math.max(1, kb))} KB`
      : `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(kb / 1024)} MB`;
  return `${KIND[file.mime]} · ${size}`;
}

/**
 * AC28.2: a tab of its own cannot read this page's language, so the link carries it for the page
 * shown when the file does not come.
 */
export const tabHref = (href: string, lang: string) =>
  `${href}${href.includes("?") ? "&" : "?"}lang=${lang}`;

/**
 * Slice 9: the invoice itself next to what was read from it (DESIGN §6.12). Side by side once its
 * container is 880 px wide, preview above the content below that. A document from before file
 * storage gets a plain note and its usual layout; no request is made for it.
 */
export function FileSplit({
  file,
  href,
  fileName,
  heading: Heading,
  einvoice = null,
  children,
}: {
  /** AC16.3: an e-Fatura's stored fields, previewed as text; null when none were read. */
  einvoice?: EinvoiceFacts | null;
  file: StoredFileInfo;
  href: string | null;
  fileName: string;
  heading: "h2" | "h3";
  children: ReactNode;
}) {
  const { t, lang } = useI18n();
  const v = t.documents.preview;
  if (!file || !href || file.purged) {
    // ADR-0013 §7: same empty state, own text; no day count (the period is a setting).
    return (
      <>
        <p className="fp-missing mute">{file?.purged ? v.purged : v.missing}</p>
        {children}
      </>
    );
  }
  if (file.mime === "application/xml") {
    // ADR-0010 §13 / AC16.3: XML is never rendered here (no iframe/object/img); the preview is the
    // stored fields as text, and the raw file only downloads.
    const x = t.documents.einvoice;
    return (
      <div className="fp-split">
        <section className="fp-view" aria-labelledby="fp-h">
          <Heading id="fp-h">
            {v.title} <span className="mute">{fileSummary(file, lang)}</span>
          </Heading>
          {einvoice ? (
            <EinvoicePreview facts={einvoice} />
          ) : (
            <p className="fp-fallback">{x.noPreview}</p>
          )}
          <a className="fp-open" href={href} download={fileName}>
            {x.download} ↓
          </a>
        </section>
        <div className="fp-content">{children}</div>
      </div>
    );
  }
  return (
    <div className="fp-split">
      <section className="fp-view" aria-labelledby="fp-h">
        <Heading id="fp-h">
          {v.title} <span className="mute">{fileSummary(file, lang)}</span>
        </Heading>
        <div className="fp-frame" data-kind={file.mime === "application/pdf" ? "pdf" : "image"}>
          {file.mime === "application/pdf" ? (
            <object key={href} data={href} type="application/pdf" aria-label={fileName}>
              <p className="fp-fallback">{v.cannotRender}</p>
            </object>
          ) : (
            <img key={href} src={href} alt={v.imageAlt(fileName)} />
          )}
        </div>
        <a className="fp-open" href={tabHref(href, lang)} target="_blank" rel="noopener noreferrer">
          {v.openNewTab} →
        </a>
      </section>
      <div className="fp-content">{children}</div>
    </div>
  );
}

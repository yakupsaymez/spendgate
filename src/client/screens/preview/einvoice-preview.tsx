import "./einvoice-preview.css";
import type { ReactNode } from "react";
import { formatCalendarDate } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { Amount, Code } from "../../ui/marks";
import { DeadlineNotice } from "../../ui/notice";

/**
 * AC16.3 (E6): what an e-Fatura preview shows. Every value comes from the stored row; the XML is
 * never parsed again in the browser and nothing from it reaches the DOM as markup.
 */
export type EinvoiceFacts = {
  source: string;
  einvoiceProfile: string | null;
  einvoiceType: string | null;
  supplierName: string | null;
  supplierTaxId: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  ettn: string | null;
  netMinor: number | null;
  vatMinor: number | null;
  grossMinor: number | null;
  withheldVatMinor: number | null;
  payableMinor: number | null;
  /** The stored currency (AC29.14); the approver's documents are always lira and carry none. */
  currency?: string | null;
};

type Head = Pick<
  EinvoiceFacts,
  "source" | "einvoiceProfile" | "einvoiceType" | "supplierName" | "supplierTaxId"
>;

/** Badge, scenario · type and supplier of an e-Fatura (AC15, AC16.5); nothing for the LLM path. */
export function EinvoiceHead({ head, children }: { head: Head; children?: ReactNode }) {
  const { t } = useI18n();
  const e = t.documents.einvoice;
  if (head.source !== "EINVOICE_XML") return null;
  return (
    <p className="ef-head">
      <span className="ef-badge">{e.badge}</span>
      {head.einvoiceProfile && head.einvoiceType && (
        <span>{e.scenario(head.einvoiceProfile, head.einvoiceType)}</span>
      )}
      {children}
      {head.supplierName && head.supplierTaxId && (
        <span className="mute">{e.supplier(head.supplierName, head.supplierTaxId)}</span>
      )}
    </p>
  );
}

/** AC16.4: approving here is not a GİB response; only for TICARIFATURA. */
function TicariNotice({ profile }: { profile: string | null }) {
  const { t } = useI18n();
  if (profile !== "TICARIFATURA") return null;
  const { answer, untracked } = t.documents.einvoice.ticari;
  return <DeadlineNotice lines={[answer, untracked]} />;
}

/** The e-Fatura's parsed fields as text, in place of a rendering (ADR-0010 §13). */
export function EinvoicePreview({ facts }: { facts: EinvoiceFacts }) {
  const { t, lang } = useI18n();
  const p = t.documents.einvoice.preview;
  const withheld = (facts.withheldVatMinor ?? 0) > 0;
  // AC16.4 holds for every TICARIFATURA, also one whose fields were never written (EF4).
  if (facts.invoiceNo === null) {
    return (
      <>
        <TicariNotice profile={facts.einvoiceProfile} />
        <p className="fp-fallback">{t.documents.einvoice.noPreview}</p>
      </>
    );
  }
  return (
    <>
      <TicariNotice profile={facts.einvoiceProfile} />
      <section className="ef-facts" aria-label={p.label}>
        <dl className="meta">
          <dt>{p.supplier}</dt>
          <dd>
            {facts.supplierName ?? "—"}
            {facts.supplierTaxId && (
              <>
                {" "}
                · <Code>{facts.supplierTaxId}</Code>
              </>
            )}
          </dd>
          <dt>{p.invoiceNo}</dt>
          <dd>
            <Code>{facts.invoiceNo ?? "—"}</Code>
          </dd>
          <dt>{p.invoiceDate}</dt>
          <dd>{facts.invoiceDate ? formatCalendarDate(facts.invoiceDate, lang) : "—"}</dd>
          <dt>{p.ettn}</dt>
          <dd>
            <Code>{facts.ettn ?? "—"}</Code>
          </dd>
          <dt>{p.net}</dt>
          <dd>
            <Amount minor={facts.netMinor} currency={facts.currency} />
          </dd>
          <dt>{p.vat}</dt>
          <dd>
            <Amount minor={facts.vatMinor} currency={facts.currency} />
          </dd>
          <dt>{p.gross}</dt>
          <dd>
            <Amount minor={facts.grossMinor} currency={facts.currency} />
          </dd>
          {withheld && (
            <>
              <dt>{p.payable}</dt>
              <dd>
                <Amount minor={facts.payableMinor} currency={facts.currency} />
              </dd>
            </>
          )}
        </dl>
      </section>
    </>
  );
}

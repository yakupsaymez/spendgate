import { Fragment, type ReactNode } from "react";
import type { ApprovalView } from "../../api";
import { departmentLabel } from "../../format/department";
import {
  formatMinorPlain,
  formatQuantityMilli,
  formatVatRate,
  formatWithholding,
} from "../../format/money";
import { formatCalendarDate, formatPeriod } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { SvMoney } from "../../ui/savak";
import { fileSummary } from "../preview/file-preview";

export function Items({ doc, children }: { doc: ApprovalView; children: ReactNode }) {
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

/** What the phone's sheet repeats of the page it covers: whose invoice, which budget, how much. */
export function Summary({ doc }: { doc: ApprovalView }) {
  const { t, lang } = useI18n();
  const a = t.approval;
  const department = departmentLabel(t, doc.departmentName, doc.departmentArchived);
  return (
    <dl className="sv-ap-summary">
      <div>
        <dt>{doc.supplierName ? a.receipt.supplier : a.facts.invoiceNo}</dt>
        <dd>{doc.supplierName ?? doc.invoiceNo}</dd>
      </div>
      <div>
        <dt>{a.receipt.budget}</dt>
        <dd>{`${department} · ${formatPeriod(doc.period, lang)}`}</dd>
      </div>
      <div>
        <dt>{a.amount}</dt>
        <dd>
          <SvMoney minor={doc.netMinor} unit />
        </dd>
      </div>
    </dl>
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

export function Facts({ doc }: { doc: ApprovalView }) {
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

import { formatQuantityMilli, formatVatRate } from "../format/money";
import { useI18n } from "../i18n/provider";
import { Amount } from "../ui/marks";

type Line = {
  description: string;
  quantityMilli: number;
  unitPriceMinor: number;
  discountMinor: number;
  vatRate: number;
  netMinor: number;
  vatMinor: number;
};

/** Read-only line items; figures right-aligned and tabular, scrollable by keyboard on narrow screens. */
export function LinesTable({ lines, caption }: { lines: readonly Line[]; caption: string }) {
  const { t, lang } = useI18n();
  const c = t.labels.lineColumns;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll" aria-label={caption} tabIndex={0}>
      <table className="cetvel">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{c.description}</th>
            <th scope="col" className="num">
              {c.quantityMilli}
            </th>
            <th scope="col" className="num">
              {c.unitPriceMinor}
            </th>
            <th scope="col" className="num">
              {c.discountMinor}
            </th>
            <th scope="col" className="num">
              {c.vatRate}
            </th>
            <th scope="col" className="num">
              {c.netMinor}
            </th>
            <th scope="col" className="num">
              {c.vatMinor}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: invoice lines are positional and never reordered.
            <tr key={i}>
              <td>{l.description}</td>
              <td className="num figure">{formatQuantityMilli(l.quantityMilli, lang)}</td>
              <td className="num">
                <Amount minor={l.unitPriceMinor} />
              </td>
              <td className="num">
                <Amount minor={l.discountMinor} />
              </td>
              <td className="num figure">{formatVatRate(l.vatRate, lang)}</td>
              <td className="num">
                <Amount minor={l.netMinor} />
              </td>
              <td className="num">
                <Amount minor={l.vatMinor} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Header net / VAT / gross written as a receipt sum: net + VAT = gross (M3, 0 kuruş tolerance). */
export function HeaderSum({
  net,
  vat,
  gross,
  labels,
}: {
  net: number | null;
  vat: number | null;
  gross: number | null;
  labels: { title: string; net: string; vat: string; gross: string };
}) {
  return (
    <dl className="pusula" aria-label={labels.title}>
      <div className="pusula-row">
        <dt>{labels.net}</dt>
        <dd>
          <Amount minor={net} />
        </dd>
      </div>
      <div className="pusula-row">
        <dt>+ {labels.vat}</dt>
        <dd>
          <Amount minor={vat} />
        </dd>
      </div>
      <div className="pusula-row pusula-row--total">
        <dt>= {labels.gross}</dt>
        <dd>
          <Amount minor={gross} />
        </dd>
      </div>
    </dl>
  );
}

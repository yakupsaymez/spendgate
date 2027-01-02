import type { ReactNode } from "react";
import { formatQuantityMilli, formatVatRate, formatWithholding } from "../format/money";
import { useI18n } from "../i18n/provider";
import { StopGlyph } from "../ui/glyphs";

import { Amount, Inked } from "../ui/marks";

export type Line = {
  description: string;
  quantityMilli: number;
  unitPriceMinor: number;
  discountMinor: number;
  vatRate: number;
  withholdingTenths: number;
  netMinor: number;
  vatMinor: number;
};

/** What a cell needs beyond its value: its original reading (Q1) and whether the gate failed it (M3). */
export type CellMarks = {
  original: (path: string, current: unknown) => string | null;
  failing: ReadonlySet<string>;
};
const PLAIN: CellMarks = { original: () => null, failing: new Set() };

/** The gate's verdict on one cell, in words as well as shape. */
export function FailFlag() {
  const { t } = useI18n();
  return (
    <span className="cell-flag">
      <StopGlyph />
      <span className="visually-hidden">{t.documents.correction.checks.failed}</span>
    </span>
  );
}

function MarkedCell({
  path,
  value,
  marks,
  children,
  num = true,
}: {
  path: string;
  value: unknown;
  marks: CellMarks;
  children: ReactNode;
  num?: boolean;
}) {
  const fails = marks.failing.has(path);
  const cls = [num && "num", fails && "cell--fails"].filter(Boolean).join(" ");
  return (
    <td className={cls || undefined}>
      <Inked original={marks.original(path, value)}>{children}</Inked>
      {fails && <FailFlag />}
    </td>
  );
}

export function LineHead() {
  const { t } = useI18n();
  const c = t.labels.lineColumns;
  return (
    <thead>
      <tr>
        <th scope="col">{c.description}</th>
        {(
          [
            "quantityMilli",
            "unitPriceMinor",
            "discountMinor",
            "vatRate",
            "withholdingTenths",
            "netMinor",
            "vatMinor",
          ] as const
        ).map((k) => (
          <th key={k} scope="col" className="num">
            {c[k]}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Line items as read; corrected cells in ballpoint, cells the gate rejected flagged. */
function LinesTable({
  lines,
  caption,
  marks,
  currency,
}: {
  lines: readonly Line[];
  caption: string;
  marks: CellMarks;
  currency: string | null;
}) {
  const { lang } = useI18n();
  const money = (i: number, key: keyof Line, v: number) => (
    <MarkedCell path={`lines.${i}.${key}`} value={v} marks={marks}>
      <Amount minor={v} currency={currency} />
    </MarkedCell>
  );
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll" aria-label={caption} tabIndex={0}>
      <table className="tbl">
        <caption>{caption}</caption>
        <LineHead />
        <tbody>
          {lines.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: invoice lines are positional and never reordered.
            <tr key={i}>
              <MarkedCell
                path={`lines.${i}.description`}
                value={l.description}
                marks={marks}
                num={false}
              >
                {l.description}
              </MarkedCell>
              <MarkedCell path={`lines.${i}.quantityMilli`} value={l.quantityMilli} marks={marks}>
                <span className="n">{formatQuantityMilli(l.quantityMilli, lang)}</span>
              </MarkedCell>
              {money(i, "unitPriceMinor", l.unitPriceMinor)}
              {money(i, "discountMinor", l.discountMinor)}
              <MarkedCell path={`lines.${i}.vatRate`} value={l.vatRate} marks={marks}>
                <span className="n">{formatVatRate(l.vatRate, lang)}</span>
              </MarkedCell>
              <MarkedCell
                path={`lines.${i}.withholdingTenths`}
                value={l.withholdingTenths}
                marks={marks}
              >
                <span className="n">{formatWithholding(l.withholdingTenths)}</span>
              </MarkedCell>
              {money(i, "netMinor", l.netMinor)}
              {money(i, "vatMinor", l.vatMinor)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** A stored document's lines and header sums, in its own currency. */
export function StoredLines({
  fields,
  marks,
  currency,
}: {
  fields: { lines: readonly Line[] } & Record<SumKey, number | null>;
  marks: CellMarks;
  currency: string | null;
}) {
  const { t } = useI18n();
  const title = t.documents.sheet.lines;
  return (
    <section aria-labelledby="ln-h">
      <h3 id="ln-h">{title}</h3>
      <LinesTable lines={fields.lines} caption={title} marks={marks} currency={currency} />
      <HeaderSum values={fields} marks={marks} currency={currency} />
    </section>
  );
}

type SumKey =
  | "documentDiscountMinor"
  | "netMinor"
  | "vatMinor"
  | "grossMinor"
  | "withheldVatMinor"
  | "payableMinor";

/**
 * Header net / VAT / gross written as a receipt sum: net + VAT = gross (M3, 0 kuruş tolerance).
 * AC10.1/AC10.2: the document discount and gross − withholding = payable appear when present
 * (always while editing).
 */
export function HeaderSum({
  values,
  marks = PLAIN,
  render,
  currency,
}: {
  values: Record<SumKey, number | null>;
  marks?: CellMarks;
  currency?: string | null;
  /** Editable sums replace the printed figure with an input. */
  render?: (key: SumKey) => ReactNode;
}) {
  const { t } = useI18n();
  const s = t.documents.sheet;
  const row = (key: SumKey, label: string, total = false) => {
    const fails = marks.failing.has(key);
    return (
      <div className={total ? "sum-row sum-row--total" : "sum-row"}>
        <dt>{label}</dt>
        <dd className={fails ? "cell--fails" : undefined}>
          {render ? (
            render(key)
          ) : (
            <Inked original={marks.original(key, values[key])}>
              <Amount minor={values[key]} currency={currency} />
            </Inked>
          )}
          {fails && <FailFlag />}
        </dd>
      </div>
    );
  };
  const shown = (key: SumKey) => render !== undefined || (values[key] ?? 0) > 0;
  return (
    <dl className="sum" aria-label={s.header}>
      {shown("documentDiscountMinor") && row("documentDiscountMinor", s.discount)}
      {row("netMinor", s.net)}
      {row("vatMinor", `+ ${s.vat}`)}
      {row("grossMinor", `= ${s.gross}`, true)}
      {shown("withheldVatMinor") && row("withheldVatMinor", `− ${s.withheld}`)}
      {shown("withheldVatMinor") && row("payableMinor", `= ${s.payable}`, true)}
    </dl>
  );
}

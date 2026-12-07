import { SUPPORTED_VAT_RATES, SUPPORTED_WITHHOLDING_TENTHS } from "../../contracts/documents";
import { fieldLabel } from "../format/fields";
import { formatVatRate, formatWithholding } from "../format/money";
import { useI18n } from "../i18n/provider";
import type { FieldErrors, LineDraft } from "./correction-draft";
import { type CellMarks, FailFlag, LineHead } from "./lines-table";

type TextKey = "quantity" | "unitPrice" | "discount" | "net" | "vat";
const COLUMNS: [TextKey, string][] = [
  ["quantity", "quantityMilli"],
  ["unitPrice", "unitPriceMinor"],
  ["discount", "discountMinor"],
];
const AFTER_RATE: [TextKey, string][] = [
  ["net", "netMinor"],
  ["vat", "vatMinor"],
];

/**
 * Q1: the line items become writable while the document is quarantined. Every input is named by
 * its cell ("Satır 2, KDV"); a value that differs from the saved one carries the "by hand" mark.
 */
export function LinesEditor({
  lines,
  saved,
  errors,
  marks,
  claimed,
  caption,
  onChange,
}: {
  lines: readonly LineDraft[];
  saved: readonly LineDraft[];
  errors: FieldErrors;
  marks: CellMarks;
  /** Paths already editable in an equation above: shown as live text here, never twice. */
  claimed: ReadonlySet<string>;
  caption: string;
  onChange: (index: number, next: LineDraft) => void;
}) {
  const { t, lang } = useI18n();
  const ct = t.documents.correction;

  const textCell = (i: number, key: TextKey, column: string) => {
    const path = `lines.${i}.${column}`;
    const kind = errors[path];
    const line = lines[i] as LineDraft;
    const errorId = kind ? `${path}-error` : undefined;
    if (claimed.has(path)) {
      return (
        <td key={key} className="num">
          {line[key]}
        </td>
      );
    }
    return (
      <td key={key} className={marks.failing.has(path) ? "num cell--fails" : "num"}>
        <input
          className={line[key] !== saved[i]?.[key] ? "fix fix--hand" : "fix"}
          inputMode="decimal"
          aria-label={fieldLabel(path, t)}
          aria-invalid={kind ? true : undefined}
          aria-describedby={errorId}
          value={line[key]}
          onChange={(e) => onChange(i, { ...line, [key]: e.target.value })}
        />
        {marks.failing.has(path) && <FailFlag />}
        {kind && (
          <span className="field-error" id={errorId}>
            {kind === "quantity" ? ct.quantityHint : ct.moneyHint}
          </span>
        )}
      </td>
    );
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll" aria-label={caption} tabIndex={0}>
      <table className="tbl tbl--edit">
        <caption>{caption}</caption>
        <LineHead />
        <tbody>
          {lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: invoice lines are positional and never reordered.
            <tr key={i}>
              <td>{line.description}</td>
              {COLUMNS.map(([key, column]) => textCell(i, key, column))}
              <td className="num">
                <select
                  className={line.vatRate !== saved[i]?.vatRate ? "fix fix--hand" : "fix"}
                  aria-label={fieldLabel(`lines.${i}.vatRate`, t)}
                  value={line.vatRate}
                  onChange={(e) => onChange(i, { ...line, vatRate: Number(e.target.value) })}
                >
                  {SUPPORTED_VAT_RATES.map((r) => (
                    <option key={r} value={r}>
                      {formatVatRate(r, lang)}
                    </option>
                  ))}
                </select>
              </td>
              <td className="num">
                <select
                  className={
                    line.withholdingTenths !== saved[i]?.withholdingTenths ? "fix fix--hand" : "fix"
                  }
                  aria-label={fieldLabel(`lines.${i}.withholdingTenths`, t)}
                  value={line.withholdingTenths}
                  onChange={(e) =>
                    onChange(i, { ...line, withholdingTenths: Number(e.target.value) })
                  }
                >
                  {SUPPORTED_WITHHOLDING_TENTHS.map((r) => (
                    <option key={r} value={r}>
                      {formatWithholding(r)}
                    </option>
                  ))}
                </select>
              </td>
              {AFTER_RATE.map(([key, column]) => textCell(i, key, column))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

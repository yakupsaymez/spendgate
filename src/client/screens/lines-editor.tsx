import { SUPPORTED_VAT_RATES } from "../../contracts/documents";
import { fieldLabel } from "../format/fields";
import { formatVatRate } from "../format/money";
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
 * Q1: the line items table itself becomes writable while the document is quarantined. Every input
 * is named by its cell ("Satır 2, KDV"); a value that differs from the reading turns to ballpoint.
 */
export function LinesEditor({
  lines,
  saved,
  errors,
  marks,
  caption,
  onChange,
}: {
  lines: readonly LineDraft[];
  saved: readonly LineDraft[];
  errors: FieldErrors;
  marks: CellMarks;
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
    return (
      <td key={key} className={marks.failing.has(path) ? "num cell--fails" : "num"}>
        <input
          className={`input input--figure input--amount input--cell${line[key] !== saved[i]?.[key] ? " ink-hand-input" : ""}`}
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
      <table className="cetvel cetvel--edit">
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
                  className={`input input--cell${line.vatRate !== saved[i]?.vatRate ? " ink-hand-input" : ""}`}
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
              {AFTER_RATE.map(([key, column]) => textCell(i, key, column))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

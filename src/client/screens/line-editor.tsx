import { SUPPORTED_VAT_RATES } from "../../contracts/documents";
import { formatVatRate } from "../format/money";
import { useI18n } from "../i18n/provider";
import { Field } from "../ui/controls";
import type { FieldErrors, LineDraft } from "./correction-draft";

type TextKey = "quantity" | "unitPrice" | "discount" | "net" | "vat";
const TEXT_FIELDS: [
  TextKey,
  "quantityMilli" | "unitPriceMinor" | "discountMinor" | "netMinor" | "vatMinor",
][] = [
  ["quantity", "quantityMilli"],
  ["unitPrice", "unitPriceMinor"],
  ["discount", "discountMinor"],
  ["net", "netMinor"],
  ["vat", "vatMinor"],
];

/** One invoice line of the correction form; each input is labelled "Satır N, <column>". */
export function LineEditor({
  index,
  line,
  errors,
  onChange,
}: {
  index: number;
  line: LineDraft;
  errors: FieldErrors;
  onChange: (next: LineDraft) => void;
}) {
  const { t, lang } = useI18n();
  const c = t.labels.lineColumns;
  const n = index + 1;
  const hintFor = (kind: FieldErrors[string] | undefined) =>
    kind === "quantity"
      ? t.documents.correction.quantityHint
      : kind === "money"
        ? t.documents.correction.moneyHint
        : null;

  return (
    <fieldset className="line-editor">
      <legend>{t.documents.correction.line(n, line.description)}</legend>
      <div className="form-grid">
        {TEXT_FIELDS.map(([key, column]) => (
          <Field
            key={key}
            label={t.labels.fields.line(n, c[column])}
            error={hintFor(errors[`lines.${index}.${column}`])}
          >
            {(p) => (
              <input
                {...p}
                className="input input--figure input--amount"
                inputMode="decimal"
                value={line[key]}
                onChange={(e) => onChange({ ...line, [key]: e.target.value })}
              />
            )}
          </Field>
        ))}
        <Field label={t.labels.fields.line(n, c.vatRate)}>
          {(p) => (
            <select
              {...p}
              className="input"
              value={line.vatRate}
              onChange={(e) => onChange({ ...line, vatRate: Number(e.target.value) })}
            >
              {SUPPORTED_VAT_RATES.map((r) => (
                <option key={r} value={r}>
                  {formatVatRate(r, lang)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </fieldset>
  );
}

import type { ReactNode } from "react";
import { departmentLabel, selectableDepartments } from "../../format/department";
import { useI18n } from "../../i18n/provider";
import { useDepartments } from "../../queries/documents";
import type { Draft, FieldErrors, LiveGate } from "../correction-draft";
import { LinesEditor } from "../lines-editor";
import { type CellMarks, HeaderSum } from "../lines-table";

/** The "other fields" fold of the correction form: department, keys, lines and header sums. */
export function CorrectionOther({
  draft,
  saved,
  onDraft,
  gate,
  claimed,
  marks,
  open,
  provenance,
  hintOf,
}: {
  draft: Draft;
  saved: Draft;
  onDraft: (d: Draft) => void;
  gate: LiveGate;
  /** Paths already rendered as equation inputs; they are shown read-only here. */
  claimed: ReadonlySet<string>;
  marks: CellMarks;
  open: boolean;
  provenance: (path: string) => ReactNode;
  hintOf: Record<FieldErrors[string], string>;
}) {
  const { t } = useI18n();
  const departments = useDepartments();
  const c = t.documents.correction;
  return (
    <details className="other" open={open}>
      <summary>{c.other}</summary>
      <div className="other-grid">
        <label className="term">
          <span className="t-l">{t.labels.fields.departmentId}</span>
          <select
            className={draft.departmentId !== saved.departmentId ? "fix fix--hand" : "fix"}
            value={draft.departmentId}
            onChange={(e) => onDraft({ ...draft, departmentId: e.target.value })}
          >
            {selectableDepartments(departments.data, saved.departmentId).map((d) => (
              <option key={d.id} value={d.id}>
                {departmentLabel(t, d.name, d.archivedAt !== null)}
              </option>
            ))}
          </select>
        </label>
        {(["supplierTaxId", "invoiceNo", "invoiceDate"] as const).map((key) =>
          claimed.has(key) ? null : (
            <span key={key} className="term">
              <label className="t-l" htmlFor={`fx-${key}`}>
                {t.labels.fields[key]}
              </label>
              <input
                id={`fx-${key}`}
                data-fix={key}
                className={key === "invoiceDate" ? "fix" : "fix fix--code"}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={gate.errors[key] ? true : undefined}
                aria-describedby={`fx-${key}-hint`}
                value={draft[key]}
                onChange={(e) => onDraft({ ...draft, [key]: e.target.value })}
              />
              <small id={`fx-${key}-hint`}>
                {gate.errors[key] ? (
                  <span className="field-error">{hintOf[gate.errors[key]]}</span>
                ) : key === "invoiceDate" ? (
                  c.dateHint
                ) : (
                  provenance(key)
                )}
              </small>
            </span>
          ),
        )}
      </div>
      <LinesEditor
        lines={draft.lines}
        saved={saved.lines}
        errors={gate.errors}
        marks={marks}
        claimed={claimed}
        caption={t.documents.sheet.lines}
        onChange={(i, next) =>
          onDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? next : l)) })
        }
      />
      <HeaderSum
        values={{
          documentDiscountMinor: null,
          netMinor: null,
          vatMinor: null,
          grossMinor: null,
          withheldVatMinor: null,
          payableMinor: null,
        }}
        marks={marks}
        render={(key) =>
          claimed.has(key) ? (
            <span className="n">{draft[key]}</span>
          ) : (
            <input
              className={draft[key] !== saved[key] ? "fix fix--hand" : "fix"}
              inputMode="decimal"
              aria-label={t.labels.fields[key]}
              aria-invalid={gate.errors[key] ? true : undefined}
              value={draft[key]}
              onChange={(e) => onDraft({ ...draft, [key]: e.target.value })}
            />
          )
        }
      />
    </details>
  );
}

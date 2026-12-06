import { type FormEvent, useState } from "react";
import type { DocumentFields } from "../../contracts/documents";
import type { ArithmeticCheck } from "../../domain/document";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useCorrect, useDepartments } from "../queries/documents";
import { Button } from "../ui/controls";
import { FormCellInput } from "../ui/form-cell";
import { Stack } from "../ui/layout";
import { ErrorNotice, ProblemNotice } from "../ui/notice";
import { type Draft, type FieldErrors, fromDraft, toDraft } from "./correction-draft";
import { GateChecks } from "./gate-checks";
import { LinesEditor } from "./lines-editor";
import { type CellMarks, HeaderSum } from "./lines-table";

type TextField =
  | "supplierTaxId"
  | "invoiceNo"
  | "invoiceDate"
  | "netMinor"
  | "vatMinor"
  | "grossMinor";

/**
 * Rows 6–7 (Q1, D3): while quarantined, the sheet itself is the form. Cells and line items are
 * edited where they are printed; on submit the whole gate runs again on the server.
 */
export function CorrectionForm({
  id,
  fields,
  marks,
  checks,
  onDone,
}: {
  id: string;
  fields: DocumentFields;
  marks: CellMarks;
  checks: readonly ArithmeticCheck[] | null;
  onDone: (message: string) => void;
}) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const correct = useCorrect(id);
  const [saved] = useState<Draft>(() => toDraft(fields, lang));
  const [draft, setDraft] = useState<Draft>(saved);
  const [errors, setErrors] = useState<FieldErrors>({});
  const ct = t.documents.correction;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const ink = (key: TextField) => (draft[key] !== saved[key] ? " ink-hand-input" : "");

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = fromDraft(draft, lang);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    correct.mutate(parsed.fields, {
      onSuccess: (doc) =>
        onDone(
          doc.status === "QUARANTINED" && doc.quarantineReason
            ? ct.stillQuarantined(t.labels.reason[doc.quarantineReason].label)
            : t.common.actions.correct.done,
        ),
    });
  };

  const hintOf: Record<FieldErrors[string], string> = {
    money: ct.moneyHint,
    quantity: ct.quantityHint,
    taxId: ct.taxIdHint,
    date: ct.dateHint,
  };
  const text = (key: TextField, label: string, opts: { hint?: string; amount?: boolean } = {}) => (
    <FormCellInput label={label} hint={opts.hint} error={errors[key] ? hintOf[errors[key]] : null}>
      {(p) => (
        <>
          <input
            {...p}
            className={`input input--cell${opts.amount ? " input--figure input--amount" : " input--figure"}${ink(key)}`}
            inputMode={opts.amount ? "decimal" : undefined}
            value={draft[key]}
            onChange={(e) => set({ [key]: e.target.value })}
          />
          <Was path={key} value={fields[key]} marks={marks} />
        </>
      )}
    </FormCellInput>
  );

  return (
    <form className="sheet-edit" onSubmit={onSubmit} aria-labelledby="correction-title" noValidate>
      <Stack gap={4}>
        <Stack gap={1}>
          <h3 id="correction-title">{ct.title}</h3>
          <p className="muted">{ct.intro}</p>
        </Stack>
        <div className="form-cells">
          <FormCellInput label={t.labels.fields.departmentId}>
            {(p) => (
              <select
                {...p}
                className={`input input--cell${draft.departmentId !== saved.departmentId ? " ink-hand-input" : ""}`}
                value={draft.departmentId}
                onChange={(e) => set({ departmentId: e.target.value })}
              >
                {departments.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </FormCellInput>
          {text("supplierTaxId", t.labels.fields.supplierTaxId)}
          {text("invoiceNo", t.labels.fields.invoiceNo)}
          {text("invoiceDate", t.labels.fields.invoiceDate, { hint: ct.dateHint })}
        </div>
        <LinesEditor
          lines={draft.lines}
          saved={saved.lines}
          errors={errors}
          marks={marks}
          caption={t.documents.sheet.lines}
          onChange={(i, next) => set({ lines: draft.lines.map((l, j) => (j === i ? next : l)) })}
        />
        <HeaderSum
          values={fields}
          marks={marks}
          render={(key) => (
            <input
              className={`input input--cell input--figure input--amount input--sum${ink(key)}`}
              inputMode="decimal"
              aria-label={t.labels.fields[key]}
              aria-invalid={errors[key] ? true : undefined}
              value={draft[key]}
              onChange={(e) => set({ [key]: e.target.value })}
            />
          )}
        />
        {checks && <GateChecks checks={checks} />}
        <div>
          <Button type="submit" variant="primary" disabled={correct.isPending}>
            {t.common.actions.correct.label}
          </Button>
        </div>
        {Object.keys(errors).length > 0 && <ProblemNotice problem={ct.invalid} />}
        {correct.isError && <ErrorNotice code={errorCodeOf(correct.error)} />}
      </Stack>
    </form>
  );
}

/** The first reading of a field already corrected once, kept small and struck under the input. */
function Was({ path, value, marks }: { path: string; value: unknown; marks: CellMarks }) {
  const { t } = useI18n();
  const was = marks.original(path, value);
  if (!was) return null;
  return (
    <del className="ink-was">
      <span className="visually-hidden">{t.common.ink.readAs} </span>
      {was}
    </del>
  );
}

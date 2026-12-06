import { type FormEvent, useState } from "react";
import type { DocumentFields } from "../../contracts/documents";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useCorrect, useDepartments } from "../queries/documents";
import { Button, Field } from "../ui/controls";
import { Stack } from "../ui/layout";
import { ErrorNotice, ProblemNotice } from "../ui/notice";
import { type Draft, type FieldErrors, fromDraft, toDraft } from "./correction-draft";
import { LineEditor } from "./line-editor";

/** Rows 6–7 (Q1, D3): the only place a sheet is writable; the full gate runs again on submit. */
export function CorrectionForm({
  id,
  fields,
  onDone,
}: {
  id: string;
  fields: DocumentFields;
  onDone: (message: string) => void;
}) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const correct = useCorrect(id);
  const [draft, setDraft] = useState<Draft>(() => toDraft(fields, lang));
  const [errors, setErrors] = useState<FieldErrors>({});
  const ct = t.documents.correction;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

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

  const moneyField = (key: "netMinor" | "vatMinor" | "grossMinor") => (
    <Field label={t.labels.fields[key]} error={errors[key] ? ct.moneyHint : null}>
      {(p) => (
        <input
          {...p}
          className="input input--figure input--amount"
          inputMode="decimal"
          value={draft[key]}
          onChange={(e) => set({ [key]: e.target.value })}
        />
      )}
    </Field>
  );

  return (
    <form className="correction" onSubmit={onSubmit} aria-labelledby="correction-title" noValidate>
      <Stack gap={4}>
        <h3 id="correction-title">{ct.title}</h3>
        <p className="muted">{ct.intro}</p>
        <div className="form-grid">
          <Field label={t.labels.fields.departmentId}>
            {(p) => (
              <select
                {...p}
                className="input"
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
          </Field>
          <Field
            label={t.labels.fields.supplierTaxId}
            error={errors.supplierTaxId ? ct.taxIdHint : null}
          >
            {(p) => (
              <input
                {...p}
                className="input input--figure"
                inputMode="numeric"
                value={draft.supplierTaxId}
                onChange={(e) => set({ supplierTaxId: e.target.value })}
              />
            )}
          </Field>
          <Field label={t.labels.fields.invoiceNo}>
            {(p) => (
              <input
                {...p}
                className="input input--figure"
                value={draft.invoiceNo}
                onChange={(e) => set({ invoiceNo: e.target.value })}
              />
            )}
          </Field>
          <Field label={t.labels.fields.invoiceDate}>
            {(p) => (
              <input
                {...p}
                className="input"
                type="date"
                value={draft.invoiceDate}
                onChange={(e) => set({ invoiceDate: e.target.value })}
              />
            )}
          </Field>
          {moneyField("netMinor")}
          {moneyField("vatMinor")}
          {moneyField("grossMinor")}
        </div>
        {draft.lines.map((line, i) => (
          <LineEditor
            // biome-ignore lint/suspicious/noArrayIndexKey: invoice lines are positional and never reordered.
            key={i}
            index={i}
            line={line}
            errors={errors}
            onChange={(next) => set({ lines: draft.lines.map((l, j) => (j === i ? next : l)) })}
          />
        ))}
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

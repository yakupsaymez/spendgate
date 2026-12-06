import { type FormEvent, useState } from "react";
import { PERIOD_PATTERN } from "../../contracts/budget";
import { errorCodeOf } from "../api-error";
import { parseMoney } from "../format/money";
import { useI18n } from "../i18n/provider";
import { useSaveLimit } from "../queries/budget";
import { useDepartments } from "../queries/documents";
import { Button, Field } from "../ui/controls";
import { Stack } from "../ui/layout";
import { DoneNotice, ErrorNotice } from "../ui/notice";

/** E5: opens an envelope or changes its limit; never below what is already committed. */
export function LimitForm({ onSaved }: { onSaved: (period: string) => void }) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const save = useSaveLimit();
  const [departmentId, setDepartmentId] = useState("");
  const [period, setPeriod] = useState("");
  const [limit, setLimit] = useState("");
  const [invalid, setInvalid] = useState<{ period: boolean; limit: boolean }>({
    period: false,
    limit: false,
  });
  const f = t.budget.limitForm;
  const selected = departmentId || departments.data?.[0]?.id || "";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const limitMinor = parseMoney(limit, lang);
    const next = { period: !PERIOD_PATTERN.test(period), limit: limitMinor === null };
    setInvalid(next);
    if (next.period || limitMinor === null) return;
    save.mutate(
      { departmentId: selected, period, limitMinor },
      { onSuccess: () => onSaved(period) },
    );
  };

  return (
    <form
      id="limit-form"
      className="limit-form"
      onSubmit={onSubmit}
      aria-labelledby="limit-title"
      noValidate
    >
      <Stack gap={3}>
        <h3 id="limit-title">{f.title}</h3>
        <div className="form-grid">
          <Field label={f.department}>
            {(p) => (
              <select
                {...p}
                className="input"
                value={selected}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                {departments.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={f.period} error={invalid.period ? f.invalidPeriod.fix : null}>
            {(p) => (
              <input
                {...p}
                className="input"
                type="month"
                placeholder="YYYY-MM"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                required
              />
            )}
          </Field>
          <Field
            label={f.limit}
            hint={f.limitHint}
            error={invalid.limit ? f.invalidLimit.fix : null}
          >
            {(p) => (
              <input
                {...p}
                className="input input--figure input--amount"
                inputMode="decimal"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                required
              />
            )}
          </Field>
        </div>
        <div>
          <Button type="submit" variant="primary" disabled={save.isPending || !selected}>
            {t.common.actions.saveLimit.label}
          </Button>
        </div>
        {save.isError && <ErrorNotice code={errorCodeOf(save.error)} />}
        {save.isSuccess && <DoneNotice>{t.common.actions.saveLimit.done}</DoneNotice>}
      </Stack>
    </form>
  );
}

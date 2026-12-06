import { type FormEvent, useState } from "react";
import { errorCodeOf } from "../api-error";
import { parseMoney } from "../format/money";
import { currentPeriod, monthNames } from "../format/time";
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
  // E1: a period is a year and a month picked by name; no free text, no browser month widget.
  const [period, setPeriod] = useState(() => currentPeriod(new Date()));
  const [limit, setLimit] = useState("");
  const [invalidLimit, setInvalidLimit] = useState(false);
  const [year, month] = period.split("-") as [string, string];
  const thisYear = Number(currentPeriod(new Date()).slice(0, 4));
  const years = Array.from({ length: 7 }, (_, i) => String(thisYear + 1 - i));
  const f = t.budget.limitForm;
  const selected = departmentId || departments.data?.[0]?.id || "";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const limitMinor = parseMoney(limit, lang);
    setInvalidLimit(limitMinor === null);
    if (limitMinor === null) return;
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
          <fieldset className="period-pick">
            <legend className="field-label">{f.period}</legend>
            <div className="period-pick-row">
              <Field label={f.month}>
                {(p) => (
                  <select
                    {...p}
                    className="input"
                    value={month}
                    onChange={(e) => setPeriod(`${year}-${e.target.value}`)}
                  >
                    {monthNames(lang).map((name, i) => {
                      const value = String(i + 1).padStart(2, "0");
                      return (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      );
                    })}
                  </select>
                )}
              </Field>
              <Field label={f.year}>
                {(p) => (
                  <select
                    {...p}
                    className="input"
                    value={year}
                    onChange={(e) => setPeriod(`${e.target.value}-${month}`)}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </fieldset>
          <Field
            label={f.limit}
            hint={f.limitHint}
            error={invalidLimit ? f.invalidLimit.fix : null}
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

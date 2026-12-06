import { useState } from "react";
import type { EnvelopeRow } from "../api";
import { errorCodeOf } from "../api-error";
import { formatPeriod } from "../format/time";
import { useI18n } from "../i18n/provider";
import { useEnvelopes } from "../queries/budget";
import { Field } from "../ui/controls";
import { Stack } from "../ui/layout";
import { Amount } from "../ui/marks";
import { ErrorNotice, Loading } from "../ui/notice";
import { LimitForm } from "./limit-form";

/** FINANCE: each department's monthly envelope written as the E2 sum. */
export function EnvelopePanel() {
  const { t, lang } = useI18n();
  const envelopes = useEnvelopes();
  const [chosen, setChosen] = useState<string | null>(null);
  const e = t.budget.envelopes;

  const rows = envelopes.data ?? [];
  const periods = [...new Set(rows.map((r) => r.period))].sort().reverse();
  const period = chosen && periods.includes(chosen) ? chosen : (periods[0] ?? null);

  return (
    <section className="envelopes" aria-labelledby="envelopes-title">
      <Stack gap={5}>
        <h2 id="envelopes-title">{e.title}</h2>
        {envelopes.isError && <ErrorNotice code={errorCodeOf(envelopes.error)} />}
        {envelopes.isPending && <Loading />}
        {envelopes.isSuccess && periods.length === 0 && (
          <p className="empty">
            <a href="#limit-form">{e.empty}</a>
          </p>
        )}
        {period && (
          <Field label={e.period}>
            {(p) => (
              <select
                {...p}
                className="input input--narrow"
                value={period}
                onChange={(ev) => setChosen(ev.target.value)}
              >
                {periods.map((pr) => (
                  <option key={pr} value={pr}>
                    {formatPeriod(pr, lang)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {period && (
          <ul className="envelope-grid">
            {rows
              .filter((r) => r.period === period)
              .map((r) => (
                <li key={r.id}>
                  <EnvelopeSum row={r} />
                </li>
              ))}
          </ul>
        )}
        <LimitForm onSaved={setChosen} />
      </Stack>
    </section>
  );
}

function EnvelopeSum({ row }: { row: EnvelopeRow }) {
  const { t, lang } = useI18n();
  const e = t.budget.envelopes;
  const title = e.envelopeOf(row.departmentName);
  const used = row.reservedMinor + row.ledgerMinor;
  return (
    <article className="zarf" aria-label={title}>
      <Stack gap={3}>
        <h3 className="zarf-title">
          {title}
          <span className="muted"> {formatPeriod(row.period, lang)}</span>
        </h3>
        <dl className="pusula">
          <div className="pusula-row">
            <dt>{e.limit}</dt>
            <dd>
              <Amount minor={row.limitMinor} />
            </dd>
          </div>
          <div className="pusula-row">
            <dt>− {e.reserved}</dt>
            <dd>
              <Amount minor={row.reservedMinor} />
            </dd>
          </div>
          <div className="pusula-row">
            <dt>− {e.ledger}</dt>
            <dd>
              <Amount minor={row.ledgerMinor} />
            </dd>
          </div>
          <div className="pusula-row pusula-row--total">
            <dt>= {e.available}</dt>
            <dd>
              <Amount minor={row.availableMinor} size="lead" />
            </dd>
          </div>
        </dl>
        <meter
          className="usage"
          min={0}
          max={Math.max(row.limitMinor, 1)}
          value={Math.max(used, 0)}
          aria-label={`${e.usage}: ${title}`}
        />
      </Stack>
    </article>
  );
}

import type { ApprovalView } from "../api";
import { fieldLabel, fieldValue } from "../format/fields";
import { formatInstant } from "../format/time";
import { useI18n } from "../i18n/provider";

/** Q1/Q2: every corrected field with old and new value, the actor's role and Istanbul time. */
export function CorrectionHistory({ corrections }: { corrections: ApprovalView["corrections"] }) {
  const { t, lang } = useI18n();
  const c = t.approval.historyColumns;
  // The approver has no department list; a corrected department shows as a dash, never an id.
  const noDepartment = () => undefined;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll carbon" aria-label={t.approval.history} tabIndex={0}>
      <table className="cetvel">
        <caption>{t.approval.history}</caption>
        <thead>
          <tr>
            <th scope="col">{c.field}</th>
            <th scope="col" className="num">
              {c.before}
            </th>
            <th scope="col" className="num">
              {c.after}
            </th>
            <th scope="col">{c.actor}</th>
            <th scope="col">{c.at}</th>
          </tr>
        </thead>
        <tbody>
          {corrections.map((row) => (
            <tr key={row.id}>
              <td>{fieldLabel(row.field, t)}</td>
              <td className="num figure">
                {fieldValue(row.field, row.before, lang, noDepartment)}
              </td>
              <td className="num figure">{fieldValue(row.field, row.after, lang, noDepartment)}</td>
              <td>{row.actorRole ? t.labels.actors[row.actorRole] : t.labels.actors.SYSTEM}</td>
              <td className="figure">{formatInstant(row.at, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

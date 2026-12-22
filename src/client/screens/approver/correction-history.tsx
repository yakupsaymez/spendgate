import type { ApprovalView } from "../../api";
import { departmentLabel } from "../../format/department";
import { fieldLabel, fieldValue } from "../../format/fields";
import { formatInstant } from "../../format/time";
import { useI18n } from "../../i18n/provider";

/** Q1/Q2: every corrected field with old and new value, the actor's role and Istanbul time. */
export function CorrectionHistory({ corrections }: { corrections: ApprovalView["corrections"] }) {
  const { t, lang } = useI18n();
  const c = t.approval.historyColumns;
  // AC23D.1: the server resolves a corrected department to its name; an unknown one is a dash.
  const shown = (row: ApprovalView["corrections"][number], side: "before" | "after") => {
    if (!row.department) return fieldValue(row.field, row[side], lang, () => undefined);
    const department = row.department[side];
    return department ? departmentLabel(t, department.name, department.archived) : "—";
  };
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll" aria-label={t.approval.history} tabIndex={0}>
      <table className="tbl">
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
              <td className="num">{shown(row, "before")}</td>
              <td className="num">{shown(row, "after")}</td>
              <td>{row.actorRole ? t.labels.actors[row.actorRole] : t.labels.actors.SYSTEM}</td>
              <td className="n">{formatInstant(row.at, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

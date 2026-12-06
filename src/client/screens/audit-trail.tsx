import type { DocumentDetail } from "../api";
import { actorOf, fieldLabel, fieldValue } from "../format/fields";
import { formatMinor } from "../format/money";
import { formatInstant, formatPeriod } from "../format/time";
import type { Dictionary } from "../i18n/dictionary";
import type { Lang } from "../i18n/lang";
import { useI18n } from "../i18n/provider";
import { useDepartments } from "../queries/documents";

type AuditRow = DocumentDetail["audit"][number];

const prop = (payload: unknown, key: string): unknown =>
  payload !== null && typeof payload === "object"
    ? (payload as Record<string, unknown>)[key]
    : null;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const minor = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);

function detailOf(
  row: AuditRow,
  t: Dictionary,
  lang: Lang,
  departmentName: (id: string) => string | undefined,
): string {
  const a = t.documents.audit;
  switch (row.event) {
    case "FIELD_CORRECTED": {
      const field = text(prop(row.before, "field"));
      const show = (v: unknown) => fieldValue(field, v, lang, departmentName);
      return a.change(
        fieldLabel(field, t),
        show(prop(row.before, "value")),
        show(prop(row.after, "value")),
      );
    }
    case "QUARANTINED": {
      const reason = prop(row.after, "quarantineReason");
      return typeof reason === "string" && reason in t.labels.reason
        ? t.labels.reason[reason as keyof Dictionary["labels"]["reason"]].label
        : "";
    }
    case "SUBMITTED":
      return a.reserved(
        formatMinor(minor(prop(row.after, "amountMinor")), lang),
        formatPeriod(text(prop(row.after, "period")), lang),
      );
    case "REVERSED":
      return a.reversed(
        formatMinor(minor(prop(row.after, "amountMinor")), lang),
        text(prop(row.after, "reason")),
      );
    case "APPROVED":
    case "REJECTED": {
      const approver = text(prop(row.after, "approver"));
      return approver ? a.approver(approver) : "";
    }
    default:
      return "";
  }
}

/** The stub's bottom: append-only history (L1), newest last, exactly as the database holds it. */
export function AuditTrail({ audit }: { audit: readonly AuditRow[] }) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const departmentName = (id: string) => departments.data?.find((d) => d.id === id)?.name;
  const a = t.documents.audit;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
    <section className="table-scroll stub-bottom" aria-label={a.title} tabIndex={0}>
      <table className="cetvel cetvel--audit">
        <caption>{a.title}</caption>
        <thead>
          <tr>
            <th scope="col">{a.event}</th>
            <th scope="col">{a.detail}</th>
            <th scope="col">{a.actor}</th>
            <th scope="col">{a.at}</th>
          </tr>
        </thead>
        <tbody>
          {audit.map((row) => (
            <tr key={row.id}>
              <td>{t.labels.events[row.event]}</td>
              <td>{detailOf(row, t, lang, departmentName)}</td>
              <td>{t.labels.actors[actorOf(row.event, row.actorId)]}</td>
              <td className="figure">{formatInstant(row.createdAt, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

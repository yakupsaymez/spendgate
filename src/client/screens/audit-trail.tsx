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

/**
 * The open stub's carbon copy (L1): every audited step, append-only and newest last, exactly as the
 * database holds it. It lives in the stub column because it only ever grows.
 */
export function AuditTrail({ audit }: { audit: readonly AuditRow[] }) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const departmentName = (id: string) => departments.data?.find((d) => d.id === id)?.name;
  const a = t.documents.audit;
  return (
    <section className="carbon" aria-label={a.title}>
      <h3 className="carbon-title">{a.title}</h3>
      <ol className="carbon-list">
        {audit.map((row) => {
          const detail = detailOf(row, t, lang, departmentName);
          return (
            <li key={row.id} className="carbon-entry">
              <span className="carbon-event">{t.labels.events[row.event]}</span>
              {detail && <span className="carbon-detail">{detail}</span>}
              <span className="carbon-meta">
                {t.labels.actors[actorOf(row.event, row.actorId)]},{" "}
                <time className="figure" dateTime={String(row.createdAt)}>
                  {formatInstant(row.createdAt, lang)}
                </time>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

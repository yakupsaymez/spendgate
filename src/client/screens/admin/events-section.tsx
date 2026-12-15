import { useState } from "react";
import {
  ADMIN_EVENTS,
  ADMIN_SUBJECT_KINDS,
  type AdminEvent,
  type AdminEventRow,
  type AdminSubjectKind,
} from "../../../contracts/admin";
import { errorCodeOf } from "../../api-error";
import { formatInstant } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import { useI18n } from "../../i18n/provider";
import { useAdminEvents } from "../../queries/admin";
import { Button, Field } from "../../ui/controls";
import { ErrorNotice, Loading } from "../../ui/notice";

const PAGE_SIZE = 25;
type Snap = Record<string, unknown>;
type Fields = Dictionary["admin"]["events"]["fields"];

/** One readable line per event: what changed, never raw jsonb (ADR-0012 §9). */
function changeOf(row: AdminEventRow, t: Dictionary): string {
  const e = t.admin.events;
  const status = (key: string, v: unknown) =>
    v === null
      ? t.admin.status.active
      : key === "archivedAt"
        ? t.admin.status.archived
        : t.admin.status.disabled;
  const show = (key: string, v: unknown) =>
    key === "archivedAt" || key === "disabledAt"
      ? status(key, v)
      : key === "role"
        ? t.common.roles[v as "OPERATOR" | "FINANCE"]
        : v === null
          ? "—"
          : String(v);
  if (row.event === "USER_PASSWORD_RESET") return e.passwordOnly;
  const after = (row.after ?? {}) as Snap;
  if (row.before === null) {
    const key = row.subjectKind === "USER" ? "role" : "approverEmail";
    return `${e.fields[key]}: ${show(key, after[key])}`;
  }
  const before = row.before as Snap;
  const changed = Object.keys(after).filter((k) => before[k] !== after[k]);
  if (changed.length === 0) return e.unchanged;
  return changed
    .map((k) => `${e.fields[k as keyof Fields]}: ${show(k, before[k])} → ${show(k, after[k])}`)
    .join("; ");
}

/** AC19.6: the administration trail, newest first, filtered by event and subject kind. */
export function EventsSection() {
  const { t, lang } = useI18n();
  const e = t.admin.events;
  const [event, setEvent] = useState<AdminEvent | undefined>(undefined);
  const [subjectKind, setSubjectKind] = useState<AdminSubjectKind | undefined>(undefined);
  const [page, setPage] = useState(1);
  const q = useAdminEvents({
    page: String(page),
    pageSize: String(PAGE_SIZE),
    ...(event ? { event } : {}),
    ...(subjectKind ? { subjectKind } : {}),
  });
  const data = q.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  return (
    <section className="admin-sec" aria-labelledby="adm-events">
      <div className="admin-h">
        <h2 id="adm-events">
          {e.title}
          {data && <span className="mute"> · {data.total}</span>}
        </h2>
        <div className="admin-filters">
          <Field label={e.filterEvent}>
            {(p) => (
              <select
                {...p}
                value={event ?? ""}
                onChange={(ev) => {
                  setEvent((ev.target.value || undefined) as AdminEvent | undefined);
                  setPage(1);
                }}
              >
                <option value="">{e.all}</option>
                {ADMIN_EVENTS.map((k) => (
                  <option key={k} value={k}>
                    {e.names[k]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={e.filterSubject}>
            {(p) => (
              <select
                {...p}
                value={subjectKind ?? ""}
                onChange={(ev) => {
                  setSubjectKind((ev.target.value || undefined) as AdminSubjectKind | undefined);
                  setPage(1);
                }}
              >
                <option value="">{e.all}</option>
                {ADMIN_SUBJECT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {e.subjects[k]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </div>
      {q.isPending && <Loading />}
      {q.isError && <ErrorNotice code={errorCodeOf(q.error)} />}
      {data && data.total === 0 && <p className="empty">{e.empty}</p>}
      {data && data.total > 0 && (
        <>
          <div className="table-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">{e.columns.at}</th>
                  <th scope="col">{e.columns.actor}</th>
                  <th scope="col">{e.columns.event}</th>
                  <th scope="col">{e.columns.subject}</th>
                  <th scope="col">{e.columns.change}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{formatInstant(r.createdAt, lang)}</td>
                    <td className={r.actorEmail ? undefined : "mute"}>
                      {r.actorEmail ?? e.system}
                    </td>
                    <td>{e.names[r.event]}</td>
                    <td>{r.subjectLabel ?? "—"}</td>
                    <td className="mute">{changeOf(r, t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pager">
            <Button small disabled={page <= 1} onClick={() => setPage(page - 1)}>
              ‹ {e.prev}
            </Button>
            <span className="mute">{e.pageOf(page, pages)}</span>
            <Button small disabled={page >= pages} onClick={() => setPage(page + 1)}>
              {e.next} ›
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

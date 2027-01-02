import { useEffect, useId, useRef, useState } from "react";
import {
  ADMIN_SUBJECT_KINDS,
  type AdminEvent,
  type AdminEventRow,
  type AdminSubjectKind,
} from "../../../contracts/admin";
import { departmentLabel } from "../../format/department";
import { formatInstant } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useAdminDepartments, useAdminEvents } from "../../queries/admin";
import { SvButton } from "../../ui/savak";
import { eventLine, eventsOf } from "./event-line";

const PAGE_SIZE = 25;
type View = { event?: AdminEvent; subjectKind?: AdminSubjectKind; page: number };
type Page = { rows: AdminEventRow[]; total: number };

const paramsOf = ({ event, subjectKind, page }: View) => ({
  page: String(page),
  pageSize: String(PAGE_SIZE),
  ...(event ? { event } : {}),
  ...(subjectKind ? { subjectKind } : {}),
});

/**
 * The page on screen is the last one that arrived: it stays while another one loads and when that
 * one fails. `total` is the whole log's, whatever the filters say.
 */
function useEventLog() {
  const [asked, setAsked] = useState<View>({ page: 1 });
  const q = useAdminEvents(paramsOf(asked));
  const whole = useAdminEvents({ page: "1", pageSize: "1" });
  const [shown, setShown] = useState<{ view: View; data: Page } | null>(null);
  if (q.data && q.data !== shown?.data) setShown({ view: asked, data: q.data });
  const retry = () => {
    void q.refetch();
    if (whole.isError) void whole.refetch();
  };
  const ask = (next: View) => {
    // Asking again for what has just failed changes no key, so it is fetched by hand.
    if (JSON.stringify(paramsOf(next)) === JSON.stringify(paramsOf(asked))) retry();
    else setAsked(next);
  };
  const loading = q.data === undefined && !q.isError;
  return { asked, ask, retry, shown, loading, failed: q.isError, total: whole.data?.total };
}

/** A control that was disabled while its answer loaded gets the focus back. */
function useFocusBack(settled: boolean) {
  const back = useRef<HTMLSelectElement | HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!settled) return;
    const el = back.current;
    back.current = null;
    if (!el?.isConnected || document.activeElement !== document.body) return;
    // At either end of the log the pressed button stays disabled; its neighbour takes the focus.
    const next = el.disabled ? el.parentElement?.querySelector("button:enabled") : el;
    if (next instanceof HTMLElement) next.focus();
  });
  return (el: HTMLSelectElement | HTMLButtonElement) => {
    back.current = el;
  };
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <span className="sv-events-state" role="alert">
      <span className="sv-stop">{text}</span>
      <SvButton onClick={onRetry}>{t.common.actions.retry.label}</SvButton>
    </span>
  );
}

function Running() {
  const { t } = useI18n();
  return (
    <span className="sv-soft" role="status">
      {t.common.loading}
    </span>
  );
}

function Filter<T extends string>({
  label,
  value,
  options,
  disabled,
  onPick,
}: {
  label: string;
  value: T | undefined;
  options: readonly (readonly [T, string])[];
  disabled: boolean;
  onPick: (value: T | undefined, el: HTMLSelectElement) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <span className="sv-events-filter">
      <label className="sv-soft" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onPick((e.target.value || undefined) as T | undefined, e.target)}
      >
        <option value="">{t.admin.events.all}</option>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </span>
  );
}

function Rows({ rows, waiting }: { rows: AdminEventRow[]; waiting: boolean }) {
  const { t, lang } = useI18n();
  const e = t.admin.events;
  // A15: an archived department is marked wherever it is named.
  const departments = useAdminDepartments().data;
  const subject = (r: AdminEventRow) => {
    if (r.subjectLabel === null) return "—";
    const archived = departments?.some((d) => d.id === r.subjectId && d.archivedAt !== null);
    return departmentLabel(t, r.subjectLabel, archived === true);
  };
  return (
    <table className={waiting ? "sv-events-waiting" : undefined} aria-busy={waiting}>
      <thead>
        <tr>
          <th scope="col">{e.columns.at}</th>
          <th scope="col">{e.columns.event}</th>
          <th scope="col">{e.columns.subject}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{formatInstant(r.createdAt, lang)}</td>
            <td>
              <b>{e.names[r.event]}</b>
              <div className="sv-events-detail">{eventLine(r, t)}</div>
            </td>
            <td>{subject(r)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** AC19.6: the administration trail, newest first, filtered by subject kind and then by event. */
export function EventsSection() {
  const { t } = useI18n();
  const e = t.admin.events;
  const { asked, ask, retry, shown, loading, failed, total } = useEventLog();
  const focusLater = useFocusBack(!loading && !failed);

  const body = () => {
    if (!shown) {
      if (failed) return <Failed text={e.failed} onRetry={retry} />;
      return (
        <p className="sv-events-state sv-soft" role="status">
          {e.loading}
        </p>
      );
    }
    const { view, data } = shown;
    const filtered = view.event !== undefined || view.subjectKind !== undefined;
    if (!filtered && data.total === 0) return <p className="sv-events-empty">{e.empty}</p>;
    // What is being waited for: another page of the same filters, or other filters.
    const turning =
      asked.event === view.event &&
      asked.subjectKind === view.subjectKind &&
      asked.page !== view.page;
    const pages = Math.ceil(data.total / PAGE_SIZE);
    const turn = (page: number, el: HTMLButtonElement) => {
      focusLater(el);
      ask({ ...view, page });
    };
    return (
      <>
        <div className="sv-events-filters">
          <Filter
            label={e.filterSubject}
            value={asked.subjectKind}
            options={ADMIN_SUBJECT_KINDS.map((k) => [k, e.subjects[k]] as const)}
            disabled={loading}
            onPick={(subjectKind, el) => {
              focusLater(el);
              const keeps = asked.event && eventsOf(subjectKind).includes(asked.event);
              ask({ subjectKind, event: keeps ? asked.event : undefined, page: 1 });
            }}
          />
          <Filter
            label={e.filterEvent}
            value={asked.event}
            options={eventsOf(asked.subjectKind).map((k) => [k, e.names[k]] as const)}
            disabled={loading}
            onPick={(event, el) => {
              focusLater(el);
              ask({ ...asked, event, page: 1 });
            }}
          />
          {!turning && loading && <Running />}
          {!turning && failed && <Failed text={e.filterFailed} onRetry={retry} />}
        </div>
        {data.total > 0 ? (
          <Rows rows={data.rows} waiting={loading} />
        ) : (
          <p className="sv-events-empty">{e.emptyFiltered}</p>
        )}
        {pages > 1 && (
          <div className="sv-events-pager" data-testid="event-pager">
            <span className="sv-soft">
              {e.range(
                data.total,
                (view.page - 1) * PAGE_SIZE + 1,
                Math.min(data.total, view.page * PAGE_SIZE),
              )}
            </span>
            {turning && loading && <Running />}
            {turning && failed && <Failed text={e.pageFailed(asked.page)} onRetry={retry} />}
            <div className="sv-events-turn">
              <SvButton
                tone="light"
                disabled={loading || view.page <= 1}
                onClick={(ev) => turn(view.page - 1, ev.currentTarget)}
              >
                ‹ {e.prev}
              </SvButton>
              <span>{e.pageOf(view.page, pages)}</span>
              <SvButton
                tone="light"
                disabled={loading || view.page >= pages}
                onClick={(ev) => turn(view.page + 1, ev.currentTarget)}
              >
                {e.next} ›
              </SvButton>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <section className="sv-events" aria-labelledby="adm-events">
      <div className="sv-events-head">
        <h2 id="adm-events">{e.title}</h2>
        {total !== undefined && <span className="sv-soft">{e.total(total)}</span>}
      </div>
      {body()}
    </section>
  );
}

import "./yonetim.css";
import { Fragment, type ReactNode, useRef } from "react";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";
import { keepPlaces } from "./places";
import type { AdminOpen, Section } from "./use-admin-open";

/** The server's rows, each one staying where it was first drawn. */
export function useKeptPlaces<T extends { id: string }>(data: T[] | undefined): T[] {
  const order = useRef<string[]>([]);
  if (data)
    order.current = keepPlaces(
      order.current,
      data.map((row) => row.id),
    );
  return order.current.flatMap((id) => data?.find((row) => row.id === id) ?? []);
}

/**
 * A list's heading with its count and its one new button, and how its request stands. Each list is
 * asked for on its own, so one that fails says so here and leaves the others working (AC37.7).
 */
export function AdminSection({
  admin,
  section,
  texts,
  query,
  count,
  adding,
  onNew,
  children,
}: {
  admin: AdminOpen;
  section: Section;
  texts: { title: string; loading: string; failed: string; newButton: string };
  query: {
    data: unknown;
    isError: boolean;
    refetch: () => Promise<{ isSuccess: boolean }>;
  };
  /** Left out while there is nothing to count. */
  count: string | null;
  adding: boolean;
  onNew: () => void;
  /** The list itself; drawn once it has arrived. */
  children: ReactNode;
}) {
  const { t } = useI18n();
  const id = `adm-${section}`;
  const arrived = query.data !== undefined;

  // The alert leaves with its button, so the focus goes to the heading once the list arrives, and to
  // the new alert's button when it does not.
  const retry = async (button: HTMLButtonElement) => {
    const { isSuccess } = await query.refetch();
    const idle = document.activeElement === button || document.activeElement === document.body;
    if (idle) admin.focus(`${section}:${isSuccess ? "title" : "retry"}`);
  };

  return (
    <section className="sv-adm" aria-labelledby={id}>
      <div className="sv-adm-head">
        <h2 id={id} tabIndex={-1} data-focus={`${section}:title`}>
          {texts.title}
        </h2>
        {count !== null && <span className="sv-soft">{count}</span>}
        <SvButton
          data-focus={`${section}:new`}
          disabled={!arrived || admin.frozen || adding}
          onClick={onNew}
        >
          {texts.newButton}
        </SvButton>
      </div>
      {/* A list that could not be fetched again keeps its rows, and says they may be old. */}
      {query.isError && (
        <p className="sv-adm-state" role="alert">
          <span className="sv-stop">{texts.failed}</span>
          <SvButton data-focus={`${section}:retry`} onClick={(e) => void retry(e.currentTarget)}>
            {t.common.actions.retry.label}
          </SvButton>
        </p>
      )}
      {!arrived && !query.isError && (
        <p className="sv-adm-state sv-soft" role="status">
          {texts.loading}
        </p>
      )}
      {arrived && children}
    </section>
  );
}

export type Row = {
  id: string;
  /** The first cell: the text of the button that opens the row. */
  label: string;
  cells: (string | null)[];
  /** Names the open area under the row. */
  name: string;
};

/**
 * A table whose open row holds what can be done with it; a new record's form stands above the rows.
 * A press anywhere on a row opens or closes it, and the keyboard presses the button in its first
 * cell, whose click comes up to the row.
 */
export function AdminTable({
  admin,
  section,
  columns,
  newTitle,
  newForm,
  rows,
  panel,
}: {
  admin: AdminOpen;
  section: Section;
  columns: string[];
  newTitle: string;
  newForm: ReactNode;
  rows: Row[];
  /** What is in the open row. */
  panel: (id: string) => ReactNode;
}) {
  const open = admin.open?.section === section ? admin.open : null;
  return (
    <table className={`sv-adm-table--${section}`}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th scope="col" key={c}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {open && open.id === null && (
          <tr className="sv-adm-panel">
            <td colSpan={columns.length}>
              <fieldset className="sv-adm-area" aria-label={newTitle}>
                <h3>{newTitle}</h3>
                {newForm}
              </fieldset>
            </td>
          </tr>
        )}
        {rows.map((row) => {
          const mine = open?.id === row.id;
          return (
            <Fragment key={row.id}>
              <tr
                className={mine ? "sv-adm-row sv-adm-row--open" : "sv-adm-row"}
                onClick={() => admin.toggle(section, row.id)}
              >
                <th scope="row">
                  <button
                    type="button"
                    aria-expanded={mine}
                    data-focus={`${section}:row:${row.id}`}
                  >
                    {row.label}
                  </button>
                </th>
                {row.cells.map((cell, i) => (
                  <td key={columns[i + 1]}>{cell}</td>
                ))}
              </tr>
              {mine && (
                <tr className="sv-adm-panel">
                  <td colSpan={columns.length}>
                    <fieldset className="sv-adm-area" aria-label={row.name}>
                      {panel(row.id)}
                    </fieldset>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

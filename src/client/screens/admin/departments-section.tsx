import "./yonetim.css";
import { Fragment, useLayoutEffect, useRef } from "react";
import type { AdminDepartment } from "../../api";
import { departmentLabel } from "../../format/department";
import { useI18n } from "../../i18n/provider";
import {
  useAdminDepartments,
  useArchiveDepartment,
  useUnarchiveDepartment,
} from "../../queries/admin";
import { SvButton } from "../../ui/savak";
import { EditDepartmentForm, NewDepartmentForm } from "./department-form";
import { keepPlaces } from "./places";
import { StepBar, StepStatus, useStepState } from "./step-bar";
import type { AdminOpen, Open, Step } from "./use-admin-open";

/** The open row's buttons, with what was just done beside them. */
function Actions({
  admin,
  department,
  done,
}: {
  admin: AdminOpen;
  department: AdminDepartment;
  done: Step | null;
}) {
  const { t } = useI18n();
  const a = t.admin;
  // A list that arrives late can take away the button that has the focus; the row takes it then.
  const archived = department.archivedAt !== null;
  const was = useRef(archived);
  const { focus } = admin;
  useLayoutEffect(() => {
    if (was.current === archived) return;
    was.current = archived;
    if (document.activeElement === document.body) focus(`departments:row:${department.id}`);
  }, [archived, department.id, focus]);
  const steps =
    department.archivedAt === null
      ? ([
          ["edit", a.actions.edit],
          ["archive", a.actions.archive],
        ] as const)
      : ([["unarchive", a.actions.unarchive]] as const);
  return (
    <div className="sv-adm-bar">
      {steps.map(([step, label], i) => (
        <SvButton
          key={step}
          tone={i === 0 ? "ink" : "light"}
          data-focus={`departments:action:${step}`}
          onClick={() => admin.start("departments", department.id, step)}
        >
          {label}
        </SvButton>
      ))}
      <StepStatus status={done && { tone: "sv-pass", text: a.departmentSteps.done[done] }} />
    </div>
  );
}

/** Archive and restore ask in place; the focus starts on Vazgeç. */
function Confirm({
  admin,
  id,
  step,
}: {
  admin: AdminOpen;
  id: string;
  step: "archive" | "unarchive";
}) {
  const { t } = useI18n();
  const s = t.admin.departmentSteps;
  const archive = useArchiveDepartment(id);
  const restore = useUnarchiveDepartment(id);
  const request = step === "archive" ? archive : restore;
  const state = useStepState(admin, "departments", request, {
    running: s.running[step],
    noAnswer: s.noAnswer[step],
    meanwhile:
      step === "archive"
        ? { DEPARTMENT_ARCHIVED: s.meanwhile.archiveArchived }
        : { DEPARTMENT_ACTIVE: s.meanwhile.unarchiveActive },
  });
  const { focus } = admin;
  useLayoutEffect(() => focus("departments:cancel"), [focus]);
  const q = s.confirm[step];
  return (
    <>
      <p>
        <b>{q.question}</b> {q.body}
      </p>
      <StepBar
        admin={admin}
        section="departments"
        state={state}
        main={q.ok}
        onMain={() =>
          request.mutate(undefined, {
            onSuccess: () => admin.finish("departments", id, step),
          })
        }
      />
    </>
  );
}

function Panel({
  admin,
  department,
  open,
}: {
  admin: AdminOpen;
  department: AdminDepartment;
  open: Open;
}) {
  const { step } = open;
  if (step === "edit") return <EditDepartmentForm admin={admin} department={department} />;
  if (step === "archive" || step === "unarchive")
    return <Confirm admin={admin} id={department.id} step={step} />;
  return <Actions admin={admin} department={department} done={open.done} />;
}

function Rows({ admin, rows }: { admin: AdminOpen; rows: AdminDepartment[] }) {
  const { t } = useI18n();
  const a = t.admin;
  const c = a.departments.columns;
  const open = admin.open?.section === "departments" ? admin.open : null;
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{c.name}</th>
          <th scope="col">{c.approver}</th>
          <th scope="col">{c.backup}</th>
        </tr>
      </thead>
      <tbody>
        {open && open.id === null && (
          <tr className="sv-adm-panel">
            <td colSpan={3}>
              <fieldset className="sv-adm-area" aria-label={a.departmentForm.newTitle}>
                <h3>{a.departmentForm.newTitle}</h3>
                <NewDepartmentForm admin={admin} />
              </fieldset>
            </td>
          </tr>
        )}
        {rows.map((d) => {
          const mine = open?.id === d.id ? open : null;
          return (
            <Fragment key={d.id}>
              {/* The keyboard presses the name's button, whose click comes up to the row. */}
              <tr
                className={mine ? "sv-adm-row sv-adm-row--open" : "sv-adm-row"}
                onClick={() => admin.toggle("departments", d.id)}
              >
                <th scope="row">
                  <button
                    type="button"
                    aria-expanded={mine !== null}
                    data-focus={`departments:row:${d.id}`}
                  >
                    {departmentLabel(t, d.name, d.archivedAt !== null)}
                  </button>
                </th>
                <td>{d.approverEmail}</td>
                <td>{d.backupApproverEmail}</td>
              </tr>
              {mine && (
                <tr className="sv-adm-panel">
                  <td colSpan={3}>
                    <fieldset className="sv-adm-area" aria-label={d.name}>
                      <Panel admin={admin} department={d} open={mine} />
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

/** Departments and their approvers; every step happens inside the open row (Slice 37). */
export function DepartmentsSection({ admin }: { admin: AdminOpen }) {
  const { t } = useI18n();
  const a = t.admin;
  const q = useAdminDepartments();
  const order = useRef<string[]>([]);
  if (q.data)
    order.current = keepPlaces(
      order.current,
      q.data.map((d) => d.id),
    );
  const rows = order.current.flatMap((id) => q.data?.find((d) => d.id === id) ?? []);
  const adding = admin.open?.section === "departments" && admin.open.id === null;
  const active = rows.filter((d) => d.archivedAt === null).length;

  // The alert leaves with its button once the list arrives, so the focus goes to the heading.
  const retry = async (button: HTMLButtonElement) => {
    const { isSuccess } = await q.refetch();
    const idle = document.activeElement === button || document.activeElement === document.body;
    if (isSuccess && idle) admin.focus("departments:title");
  };

  const body = () => {
    if (q.data) {
      if (rows.length === 0 && !adding) return <p>{a.departments.empty}</p>;
      return <Rows admin={admin} rows={rows} />;
    }
    if (q.isError) return null;
    return (
      <p className="sv-adm-state sv-soft" role="status">
        {a.departments.loading}
      </p>
    );
  };

  return (
    // Escape comes up from the row's controls.
    <section
      className="sv-adm"
      aria-labelledby="adm-departments"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !admin.open) return;
        e.preventDefault();
        admin.back();
      }}
    >
      <div className="sv-adm-head">
        <h2 id="adm-departments" tabIndex={-1} data-focus="departments:title">
          {a.departments.title}
        </h2>
        {q.data && rows.length > 0 && (
          <span className="sv-soft">{a.departments.count(active, rows.length - active)}</span>
        )}
        <SvButton
          data-focus="departments:new"
          disabled={!q.data || admin.frozen || adding}
          onClick={() => admin.start("departments", null, "new")}
        >
          {a.actions.newDepartment}
        </SvButton>
      </div>
      {/* A list that could not be fetched again keeps its rows, and says they may be old. */}
      {q.isError && (
        <p className="sv-adm-state" role="alert">
          <span className="sv-stop">{a.departments.failed}</span>
          <SvButton onClick={(e) => void retry(e.currentTarget)}>
            {t.common.actions.retry.label}
          </SvButton>
        </p>
      )}
      {body()}
    </section>
  );
}

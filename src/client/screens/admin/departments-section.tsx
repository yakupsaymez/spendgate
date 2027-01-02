import { useLayoutEffect, useRef } from "react";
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
import { AdminSection, AdminTable, useKeptPlaces } from "./section";
import { StepBar, StepStatus, useStepState } from "./step-bar";
import type { AdminOpen, DepartmentStep, Open } from "./use-admin-open";

/** The open row's buttons, with what was just done beside them. */
function Actions({
  admin,
  department,
  done,
}: {
  admin: AdminOpen;
  department: AdminDepartment;
  done: DepartmentStep | null;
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
  const done = open.done as DepartmentStep | null;
  return <Actions admin={admin} department={department} done={done} />;
}

/** Departments and their approvers; every step happens inside the open row (Slice 37). */
export function DepartmentsSection({ admin }: { admin: AdminOpen }) {
  const { t } = useI18n();
  const a = t.admin;
  const d = a.departments;
  const q = useAdminDepartments();
  const rows = useKeptPlaces(q.data);
  const adding = admin.open?.section === "departments" && admin.open.id === null;
  const active = rows.filter((row) => row.archivedAt === null).length;

  return (
    <AdminSection
      admin={admin}
      section="departments"
      texts={{ ...d, newButton: a.actions.newDepartment }}
      query={q}
      count={rows.length > 0 ? d.count(active, rows.length - active) : null}
      adding={adding}
      onNew={() => admin.start("departments", null, "new")}
    >
      {rows.length === 0 && !adding ? (
        <p>{d.empty}</p>
      ) : (
        <AdminTable
          admin={admin}
          section="departments"
          columns={[d.columns.name, d.columns.approver, d.columns.backup]}
          newTitle={a.departmentForm.newTitle}
          newForm={<NewDepartmentForm admin={admin} />}
          rows={rows.map((row) => ({
            id: row.id,
            label: departmentLabel(t, row.name, row.archivedAt !== null),
            cells: [row.approverEmail, row.backupApproverEmail],
            name: row.name,
          }))}
          panel={(id) => {
            const department = rows.find((row) => row.id === id);
            return (
              department &&
              admin.open && <Panel admin={admin} department={department} open={admin.open} />
            );
          }}
        />
      )}
    </AdminSection>
  );
}

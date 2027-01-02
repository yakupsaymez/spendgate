import { useLayoutEffect, useRef } from "react";
import type { AdminUser } from "../../api";
import { formatDay } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useAdminUsers, useDisableUser } from "../../queries/admin";
import { useMe } from "../../session";
import { SvButton } from "../../ui/savak";
import { AdminSection, AdminTable, useKeptPlaces } from "./section";
import { StepBar, StepStatus, useStepState } from "./step-bar";
import type { AdminOpen, Open, UserStep } from "./use-admin-open";
import { NewUserForm, PasswordForm } from "./user-form";

/** The open row's buttons, with what was just done beside them. */
function Actions({
  admin,
  user,
  last,
  done,
}: {
  admin: AdminOpen;
  user: AdminUser;
  /** The only active FINANCE account, which cannot be disabled (AC37.6). */
  last: boolean;
  done: UserStep | null;
}) {
  const { t } = useI18n();
  const a = t.admin;
  // A list that arrives late can take away or close the button that has the focus.
  const shape = `${user.disabledAt === null}:${last}`;
  const was = useRef(shape);
  const { focus } = admin;
  useLayoutEffect(() => {
    if (was.current === shape) return;
    was.current = shape;
    const now = document.activeElement;
    if (now === document.body || now?.matches(":disabled")) focus(`users:row:${user.id}`);
  }, [shape, user.id, focus]);
  const button = (step: UserStep, label: string, tone: "ink" | "light", off = false) => (
    <SvButton
      tone={tone}
      disabled={off}
      data-focus={`users:action:${step}`}
      onClick={() => admin.start("users", user.id, step)}
    >
      {label}
    </SvButton>
  );
  return (
    <div className="sv-adm-bar">
      {user.disabledAt === null ? (
        <>
          {button("reset", a.actions.resetPassword, "ink")}
          {button("disable", a.actions.disable, "light", last)}
        </>
      ) : (
        button("enable", a.actions.enable, "ink")
      )}
      {last && <span className="sv-soft">{a.users.lastFinance}</span>}
      <StepStatus status={done && { tone: "sv-pass", text: a.userSteps.done[done] }} />
    </div>
  );
}

/** AC8.2: disable asks in place; the focus starts on Vazgeç. */
function ConfirmDisable({ admin, id, own }: { admin: AdminOpen; id: string; own: boolean }) {
  const { t } = useI18n();
  const s = t.admin.userSteps;
  const disable = useDisableUser(id);
  const state = useStepState(admin, "users", disable, {
    running: s.running.disable,
    noAnswer: s.noAnswer.disable,
    meanwhile: {
      USER_DISABLED: s.meanwhile.disableDisabled,
      LAST_FINANCE_ADMIN: s.meanwhile.disableLast,
    },
  });
  const { focus } = admin;
  useLayoutEffect(() => focus("users:cancel"), [focus]);
  const q = s.confirm[own ? "disableOwn" : "disable"];
  return (
    <>
      <p>
        <b>{q.question}</b> {q.body}
      </p>
      <StepBar
        admin={admin}
        section="users"
        state={state}
        main={q.ok}
        onMain={() =>
          disable.mutate(undefined, { onSuccess: () => admin.finish("users", id, "disable") })
        }
      />
    </>
  );
}

function Panel({
  admin,
  user,
  own,
  last,
  open,
}: {
  admin: AdminOpen;
  user: AdminUser;
  own: boolean;
  last: boolean;
  open: Open;
}) {
  const { step } = open;
  if (step === "reset" || step === "enable")
    return <PasswordForm key={step} admin={admin} id={user.id} step={step} own={own} />;
  if (step === "disable") return <ConfirmDisable admin={admin} id={user.id} own={own} />;
  return <Actions admin={admin} user={user} last={last} done={open.done as UserStep | null} />;
}

/** Accounts: Operators first, then Finance, each by address; every step is inside the open row. */
export function UsersSection({ admin }: { admin: AdminOpen }) {
  const { t, lang } = useI18n();
  const a = t.admin;
  const u = a.users;
  const q = useAdminUsers();
  const rows = useKeptPlaces(q.data);
  // /auth/me stays { email, role }: "you" is matched on the normalized email.
  const myEmail = useMe().data?.email.toLowerCase();
  const adding = admin.open?.section === "users" && admin.open.id === null;
  const active = rows.filter((row) => row.disabledAt === null);
  const finance = active.filter((row) => row.role === "FINANCE");
  const label = (row: AdminUser) => {
    const name = row.email === myEmail ? u.you(row.email) : row.email;
    return row.disabledAt === null ? name : u.inactiveName(name);
  };

  return (
    <AdminSection
      admin={admin}
      section="users"
      texts={{ ...u, newButton: a.actions.newUser }}
      query={q}
      count={rows.length > 0 ? u.count(active.length, rows.length - active.length) : null}
      adding={adding}
      onNew={() => admin.start("users", null, "new")}
    >
      {rows.length === 0 && !adding ? (
        <p>{u.empty}</p>
      ) : (
        <AdminTable
          admin={admin}
          section="users"
          columns={[u.columns.email, u.columns.role, u.columns.created]}
          newTitle={a.userForm.newTitle}
          newForm={<NewUserForm admin={admin} />}
          rows={rows.map((row) => ({
            id: row.id,
            label: label(row),
            cells: [t.common.roles[row.role], formatDay(row.createdAt, lang)],
            name: row.email,
          }))}
          panel={(id) => {
            const user = rows.find((row) => row.id === id);
            return (
              user &&
              admin.open && (
                <Panel
                  admin={admin}
                  user={user}
                  own={user.email === myEmail}
                  last={finance.length === 1 && finance[0]?.id === user.id}
                  open={admin.open}
                />
              )
            );
          }}
        />
      )}
    </AdminSection>
  );
}

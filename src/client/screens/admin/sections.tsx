import type { ReactNode } from "react";
import type { AdminDepartment, AdminUser } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatInstant } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useAdminDepartments, useAdminUsers } from "../../queries/admin";
import { useMe } from "../../session";
import { Button } from "../../ui/controls";
import { ErrorNotice, Loading } from "../../ui/notice";

/** What an action button opens; one dialog at a time, mounted only while open. */
export type AdminDialog =
  | { kind: "newDepartment" }
  | { kind: "editDepartment"; department: AdminDepartment }
  | { kind: "archiveDepartment"; department: AdminDepartment }
  | { kind: "unarchiveDepartment"; department: AdminDepartment }
  | { kind: "newUser" }
  | { kind: "resetPassword"; user: AdminUser }
  | { kind: "disableUser"; user: AdminUser }
  | { kind: "enableUser"; user: AdminUser };
type Open = (dialog: AdminDialog) => void;

/** Heading with its count, the section's one action, and the table states (DESIGN §8.8). */
function Section({
  id,
  title,
  count,
  action,
  query,
  empty,
  children,
}: {
  id: string;
  title: string;
  count: number | null;
  action: ReactNode;
  query: { isPending: boolean; isError: boolean; error: unknown };
  empty: string;
  children: ReactNode;
}) {
  return (
    <section className="admin-sec" aria-labelledby={id}>
      <div className="admin-h">
        <h2 id={id}>
          {title}
          {count !== null && <span className="mute"> · {count}</span>}
        </h2>
        {action}
      </div>
      {query.isPending && <Loading />}
      {query.isError && <ErrorNotice code={errorCodeOf(query.error)} />}
      {count === 0 && <p className="empty">{empty}</p>}
      {count !== null && count > 0 && <div className="table-scroll">{children}</div>}
    </section>
  );
}

export function DepartmentsSection({ onOpen }: { onOpen: Open }) {
  const { t } = useI18n();
  const a = t.admin;
  const c = a.departments.columns;
  const q = useAdminDepartments();
  const rows = q.data ?? [];
  return (
    <Section
      id="adm-departments"
      title={a.departments.title}
      count={q.isSuccess ? rows.length : null}
      action={
        <Button small onClick={() => onOpen({ kind: "newDepartment" })}>
          {a.actions.newDepartment}
        </Button>
      }
      query={q}
      empty={a.departments.empty}
    >
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">{c.name}</th>
            <th scope="col">{c.approver}</th>
            <th scope="col">{c.backup}</th>
            <th scope="col">{c.status}</th>
            <th scope="col">{c.actions}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <th scope="row">{d.name}</th>
              <td>{d.approverEmail}</td>
              <td className={d.backupApproverEmail ? undefined : "mute"}>
                {d.backupApproverEmail ?? "—"}
              </td>
              <td className={d.archivedAt ? "mute" : undefined}>
                {d.archivedAt ? a.status.archived : a.status.active}
              </td>
              <td>
                {d.archivedAt ? (
                  <Button
                    small
                    onClick={() => onOpen({ kind: "unarchiveDepartment", department: d })}
                  >
                    {a.actions.unarchive}
                  </Button>
                ) : (
                  <div className="admin-acts">
                    <Button small onClick={() => onOpen({ kind: "editDepartment", department: d })}>
                      {a.actions.edit}
                    </Button>
                    <Button
                      small
                      onClick={() => onOpen({ kind: "archiveDepartment", department: d })}
                    >
                      {a.actions.archive}
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

export function UsersSection({ onOpen }: { onOpen: Open }) {
  const { t, lang } = useI18n();
  const a = t.admin;
  const c = a.users.columns;
  const q = useAdminUsers();
  // /auth/me stays { email, role }: "you" is matched on the normalized email.
  const myEmail = useMe().data?.email.toLowerCase();
  const rows = q.data ?? [];
  return (
    <Section
      id="adm-users"
      title={a.users.title}
      count={q.isSuccess ? rows.length : null}
      action={
        <Button small onClick={() => onOpen({ kind: "newUser" })}>
          {a.actions.newUser}
        </Button>
      }
      query={q}
      empty={a.users.empty}
    >
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">{c.email}</th>
            <th scope="col">{c.role}</th>
            <th scope="col">{c.status}</th>
            <th scope="col">{c.created}</th>
            <th scope="col">{c.actions}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id}>
              <th scope="row">{u.email === myEmail ? a.users.you(u.email) : u.email}</th>
              <td>{t.common.roles[u.role]}</td>
              <td className={u.disabledAt ? "mute" : undefined}>
                {u.disabledAt ? a.status.disabled : a.status.active}
              </td>
              <td>{formatInstant(u.createdAt, lang)}</td>
              <td>
                {u.disabledAt ? (
                  <Button small onClick={() => onOpen({ kind: "enableUser", user: u })}>
                    {a.actions.enable}
                  </Button>
                ) : (
                  <div className="admin-acts">
                    <Button small onClick={() => onOpen({ kind: "resetPassword", user: u })}>
                      {a.actions.resetPassword}
                    </Button>
                    <Button small onClick={() => onOpen({ kind: "disableUser", user: u })}>
                      {a.actions.disable}
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

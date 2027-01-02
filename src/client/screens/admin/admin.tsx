import { useState } from "react";
import { useI18n } from "../../i18n/provider";
import { useAdminDepartments, useAdminUsers } from "../../queries/admin";
import { navigate } from "../../route";
import { useLogout, useMe } from "../../session";
import { SvShell } from "../../ui/savak-shell";
import { modKey } from "../frame";
import { Help } from "../keys/help";
import { Palette, type PaletteItem } from "../keys/palette";
import { useKeymap } from "../keys/use-keymap";
import { DepartmentsSection } from "./departments-section";
import { EventsSection } from "./events-section";
import { useAdminOpen } from "./use-admin-open";
import { UsersSection } from "./users-section";

/**
 * FINANCE `?view=admin`: departments and approvers, accounts, then the event log (DESIGN §8.8,
 * Slices 8, 19 and 37).
 */
export function Admin() {
  const { t } = useI18n();
  const [layer, setLayer] = useState<"palette" | "help" | null>(null);
  const a = t.admin;
  const admin = useAdminOpen();
  const { leave } = admin;
  const me = useMe().data;
  const logout = useLogout();
  // The same queries the sections read: a list that has not arrived offers nothing new.
  const departments = useAdminDepartments().data;
  const users = useAdminUsers().data;
  // Neither search nor help opens over a running request or the leave question.
  const held = admin.running || leave.asking;

  useKeymap((action) => {
    // Held, Ctrl K is still used up: it does not reach the browser either.
    if (held) return action.kind === "palette";
    if (action.kind === "palette") {
      setLayer((l) => (l === "palette" ? null : l === null ? "palette" : l));
      return true;
    }
    if (action.kind === "help") {
      setLayer("help");
      return true;
    }
    // Heard wherever the focus is, also nowhere; an open window keeps Escape to itself.
    if (action.kind === "escape" && admin.open) {
      admin.back();
      return true;
    }
    return false;
  });

  const toBudget = () => leave.ask(() => navigate("/"));
  const command = (id: string, label: string, run: () => void): PaletteItem => ({
    id,
    group: t.keys.palette.groups.command,
    label,
    search: label,
    run,
  });
  const items: PaletteItem[] = [
    {
      id: "screen-budget",
      group: t.keys.palette.groups.screen,
      label: t.common.screens.budget,
      search: t.common.screens.budget,
      run: toBudget,
    },
    ...(departments
      ? [
          command("new-department", a.actions.newDepartment, () =>
            admin.start("departments", null, "new"),
          ),
        ]
      : []),
    ...(users
      ? [command("new-user", a.actions.newUser, () => admin.start("users", null, "new"))]
      : []),
  ];

  return (
    <>
      <SvShell
        links={[
          { href: "/", label: t.common.screens.budget, current: false },
          { href: "/?view=admin", label: t.common.screens.admin, current: true },
        ]}
        findKey={modKey("K")}
        account={{
          email: me?.email ?? "",
          role: t.common.roles.FINANCE,
          leaving: logout.isPending,
          onSignOut: () => leave.ask(() => logout.mutate()),
        }}
        busy={admin.running}
        onGo={(href) => leave.ask(() => navigate(href))}
        onFind={() => {
          if (!held) setLayer("palette");
        }}
      >
        <h1 className="visually-hidden" tabIndex={-1} data-focus="admin:title">
          {a.title}
        </h1>
        <DepartmentsSection admin={admin} />
        <UsersSection admin={admin} />
        <EventsSection />
        {leave.window}
      </SvShell>
      {/* The palette and help keep their look until Slice 38: they stand outside Savak's page. */}
      {layer === "palette" && (
        <Palette items={items} docGroup={a.title} onClose={() => setLayer(null)} />
      )}
      {layer === "help" && <Help desk={false} onClose={() => setLayer(null)} />}
    </>
  );
}

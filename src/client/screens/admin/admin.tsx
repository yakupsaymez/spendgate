import "./admin.css";
import { useState } from "react";
import { useI18n } from "../../i18n/provider";
import { useAdminDepartments, useAdminUsers } from "../../queries/admin";
import { navigate } from "../../route";
import { Frame } from "../frame";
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
  // The same queries the sections read: a list that has not arrived offers nothing new.
  const departments = useAdminDepartments().data;
  const users = useAdminUsers().data;

  useKeymap((action) => {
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
      run: () => navigate("/"),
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
    <div className="app">
      <Frame onFind={() => setLayer("palette")} onHelp={() => setLayer("help")}>
        <div className="admin">
          <h1 className="visually-hidden" tabIndex={-1} data-focus="admin:title">
            {a.title}
          </h1>
          <DepartmentsSection admin={admin} />
          <UsersSection admin={admin} />
          <EventsSection />
        </div>
      </Frame>
      {layer === "palette" && (
        <Palette items={items} docGroup={a.title} onClose={() => setLayer(null)} />
      )}
      {layer === "help" && <Help desk={false} onClose={() => setLayer(null)} />}
    </div>
  );
}

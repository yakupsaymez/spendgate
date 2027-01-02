import "./admin.css";
import { useState } from "react";
import type { Dictionary } from "../../i18n/dictionary";
import { useI18n } from "../../i18n/provider";
import { navigate } from "../../route";
import { DoneNotice } from "../../ui/notice";
import { Frame } from "../frame";
import { Help } from "../keys/help";
import { Palette, type PaletteItem } from "../keys/palette";
import { useKeymap } from "../keys/use-keymap";
import {
  ArchiveDepartmentDialog,
  EditDepartmentDialog,
  NewDepartmentDialog,
  UnarchiveDepartmentDialog,
} from "./department-dialogs";
import { EventsSection } from "./events-section";
import { type AdminDialog, DepartmentsSection, UsersSection } from "./sections";
import {
  DisableUserDialog,
  EnableUserDialog,
  NewUserDialog,
  ResetPasswordDialog,
} from "./user-dialogs";

/** What was done is kept by name, not as words, so the notice follows the language (#102). */
export type DoneKey = keyof Dictionary["admin"]["done"];

function DialogView({
  dialog,
  onClose,
  onDone,
}: {
  dialog: AdminDialog;
  onClose: () => void;
  onDone: (done: DoneKey) => void;
}) {
  const props = { onClose, onDone };
  switch (dialog.kind) {
    case "newDepartment":
      return <NewDepartmentDialog {...props} />;
    case "editDepartment":
      return <EditDepartmentDialog {...props} department={dialog.department} />;
    case "archiveDepartment":
      return <ArchiveDepartmentDialog {...props} department={dialog.department} />;
    case "unarchiveDepartment":
      return <UnarchiveDepartmentDialog {...props} department={dialog.department} />;
    case "newUser":
      return <NewUserDialog {...props} />;
    case "resetPassword":
      return <ResetPasswordDialog {...props} user={dialog.user} />;
    case "disableUser":
      return <DisableUserDialog {...props} user={dialog.user} />;
    case "enableUser":
      return <EnableUserDialog {...props} user={dialog.user} />;
  }
}

/**
 * FINANCE `?view=admin`: departments and approvers, accounts, then the event log (DESIGN §8.8,
 * Slices 8 and 19).
 */
export function Admin() {
  const { t } = useI18n();
  const [layer, setLayer] = useState<"palette" | "help" | null>(null);
  const [dialog, setDialog] = useState<AdminDialog | null>(null);
  const [done, setDone] = useState<DoneKey | null>(null);
  const a = t.admin;

  const open = (next: AdminDialog) => {
    setDone(null);
    setDialog(next);
  };
  useKeymap((action) => {
    if (action.kind === "palette") {
      setLayer((l) => (l === "palette" ? null : l === null ? "palette" : l));
      return true;
    }
    if (action.kind === "help") {
      setLayer("help");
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
    command("new-department", a.actions.newDepartment, () => open({ kind: "newDepartment" })),
    command("new-user", a.actions.newUser, () => open({ kind: "newUser" })),
  ];

  return (
    <div className="app">
      <Frame onFind={() => setLayer("palette")} onHelp={() => setLayer("help")}>
        <div className="admin">
          <h1 className="visually-hidden">{a.title}</h1>
          {done && <DoneNotice>{a.done[done]}</DoneNotice>}
          <DepartmentsSection onOpen={open} />
          <UsersSection onOpen={open} />
          <EventsSection />
        </div>
      </Frame>
      {dialog && (
        <DialogView
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDone={(key) => {
            setDialog(null);
            setDone(key);
          }}
        />
      )}
      {layer === "palette" && (
        <Palette items={items} docGroup={a.title} onClose={() => setLayer(null)} />
      )}
      {layer === "help" && <Help desk={false} onClose={() => setLayer(null)} />}
    </div>
  );
}

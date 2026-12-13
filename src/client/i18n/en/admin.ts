import type { admin as tr } from "../tr/admin";

export const admin: typeof tr = {
  title: "Admin",
  archivedName: (name: string) => `${name} (archived)`,
  status: { active: "Active", archived: "Archived", disabled: "Disabled" },
  departments: {
    title: "Departments",
    empty: "No departments yet. Add the first one and its approver with New department.",
    columns: {
      name: "Name",
      approver: "Approver email",
      backup: "Backup approver",
      status: "Status",
      actions: "Actions",
    },
  },
  users: {
    title: "Users",
    empty: "No users yet.",
    you: (email: string) => `${email} (you)`,
    columns: {
      email: "Email",
      role: "Role",
      status: "Status",
      created: "Created",
      actions: "Actions",
    },
  },
  actions: {
    newDepartment: "New department…",
    newUser: "New user…",
    edit: "Edit…",
    archive: "Archive…",
    resetPassword: "Reset password…",
    disable: "Disable…",
  },
  departmentForm: {
    newTitle: "New department",
    editTitle: (name: string) => `Edit department: ${name}`,
    name: "Name",
    approverEmail: "Approver email",
    approverHint: "Approval links go to this address.",
    backupEmail: "Backup approver (optional)",
    backupHint:
      "If set, each submission also sends a separate link here; the first decision counts.",
    create: "Create",
    save: "Save",
  },
  archiveForm: {
    title: (name: string) => `Archive ${name}?`,
    body: "No new upload, submission or envelope. Pending approvals still settle; history stays readable. This cannot be undone.",
    ok: "Archive",
  },
  userForm: {
    title: "New user",
    email: "Email",
    role: "Role",
    password: "Password",
    passwordHint: "At least 12 characters.",
    ok: "Create",
  },
  passwordForm: {
    title: (email: string) => `Reset password: ${email}`,
    body: "The account's open sessions end at once; the old password stops working.",
    password: "New password",
    ok: "Reset password",
  },
  disableForm: {
    title: (email: string) => `Disable ${email}?`,
    body: "The account's open sessions end at once and it can no longer sign in. This cannot be undone.",
    ok: "Disable",
  },
  done: {
    departmentCreated: "Department created",
    departmentSaved: "Department saved",
    departmentArchived: "Department archived",
    userCreated: "User created",
    passwordReset: "Password reset",
    userDisabled: "User disabled",
  },
  passwordChanged: "Your password changed; sign in with the new one.",
};

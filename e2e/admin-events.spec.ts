import { E2E_FINANCE } from "../playwright.config";
import { isolateAdminFixtures, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  addDepartment,
  adminRow,
  announced,
  departmentStep,
  login,
  tr,
  upload,
} from "./support/ui";

const a = tr.admin;
const ev = a.events;
const run = Date.now().toString(36);
const DEPT = `Geri-${run}`;
const OP = { email: `reopen-${run}@test.local`, password: "first-pass-1234" };
const NEW_PASSWORD = "second-pass-5678";

test.beforeAll(async () => {
  await resetDocuments();
  await isolateAdminFixtures();
});

const rowOf = adminRow;
const log = (page: Page) => page.getByRole("region", { name: new RegExp(`^${ev.title}`) });

/** Opens a row action, checks DESIGN §8.8 first focus, and returns the dialog. */
async function openRow(page: Page, row: string, action: string, title: string) {
  await page.bringToFront();
  await rowOf(page, row).getByRole("button", { name: action }).click();
  const dialog = page.getByRole("dialog", { name: title });
  const field = dialog.locator("input");
  await expect(
    (await field.count()) > 0
      ? field.first()
      : dialog.getByRole("button", { name: tr.common.actions.cancel.label }),
  ).toBeFocused();
  return dialog;
}

test("AC19.4–AC19.6: re-enable, restore and read the event log from the Admin screen", async ({
  browser,
}) => {
  const fin = await (await browser.newContext()).newPage();
  const op = await (await browser.newContext()).newPage();
  await login(fin, E2E_FINANCE);
  await fin.getByRole("link", { name: tr.common.screens.admin }).click();

  await addDepartment(fin, DEPT, `approver-${run}@test.local`);

  await fin.getByRole("button", { name: a.actions.newUser }).click();
  const userDialog = fin.getByRole("dialog", { name: a.userForm.title });
  await userDialog.getByLabel(a.userForm.email).fill(OP.email);
  await userDialog.getByLabel(a.userForm.password).fill(OP.password);
  await userDialog.getByRole("button", { name: a.userForm.ok, exact: true }).click();
  await announced(fin, a.done.userCreated);

  // AC19.4: disable, then re-enable with a new password; only the new one signs in.
  const off = await openRow(fin, OP.email, a.actions.disable, a.disableForm.title(OP.email));
  await off.getByRole("button", { name: a.disableForm.ok, exact: true }).click();
  await announced(fin, a.done.userDisabled);
  const reopen = await openRow(fin, OP.email, a.actions.enable, a.enableForm.title(OP.email));
  await reopen.getByLabel(a.enableForm.password).fill(NEW_PASSWORD);
  await reopen.getByRole("button", { name: a.enableForm.ok, exact: true }).click();
  await announced(fin, a.done.userEnabled);
  await expect(rowOf(fin, OP.email)).toContainText(a.status.active);

  await op.goto("/");
  await op.getByLabel(tr.common.auth.email).fill(OP.email);
  await op.getByLabel(tr.common.auth.password).fill(OP.password);
  await op.getByRole("button", { name: tr.common.actions.login.label }).click();
  await expect(op.getByRole("alert")).toHaveText(tr.common.auth.failed.credentials);
  await login(op, { email: OP.email, password: NEW_PASSWORD });

  // AC19.5: archive, then restore; the operator can upload into it again.
  const { archive, unarchive } = a.departmentSteps.confirm;
  const arch = await departmentStep(fin, DEPT, a.actions.archive);
  await arch.getByRole("button", { name: archive.ok, exact: true }).click();
  await expect(arch.getByRole("status")).toHaveText(a.departmentSteps.done.archive);
  // A15: the log names an archived department as such, on its older rows too.
  const targets = log(fin).getByRole("row").filter({ hasText: DEPT }).locator("td:nth-child(3)");
  await expect(targets).toHaveText([a.archivedName(DEPT), a.archivedName(DEPT)]);
  const back = await departmentStep(fin, DEPT, a.actions.unarchive);
  await back.getByRole("button", { name: unarchive.ok, exact: true }).click();
  await expect(back.getByRole("status")).toHaveText(a.departmentSteps.done.unarchive);
  await expect(rowOf(fin, DEPT).first()).not.toContainText(a.archivedName(DEPT));
  await expect(targets).toHaveText([DEPT, DEPT, DEPT]);
  await op.reload();
  await upload(op, "fatura-tutarli.pdf", DEPT);

  // AC19.6: the log shows each action; the filters narrow it.
  await log(fin).getByLabel(ev.filterEvent).selectOption({ label: ev.names.USER_ENABLED });
  // The previous page stays on screen until the filtered one arrives: wait for the narrowing.
  const enabledRow = log(fin).getByRole("row").filter({ hasText: OP.email });
  await expect(enabledRow).toHaveCount(1);
  await expect(enabledRow).toContainText(ev.names.USER_ENABLED);
  await expect(enabledRow).toContainText(E2E_FINANCE.email);

  // The kind narrows the events: "re-enabled" is not a department's, so the event falls back.
  await log(fin).getByLabel(ev.filterSubject).selectOption({ label: ev.subjects.DEPARTMENT });
  await expect(log(fin).getByLabel(ev.filterEvent)).toHaveValue("");
  await expect(log(fin).getByRole("row").filter({ hasText: OP.email })).toHaveCount(0);
  const deptRows = log(fin).getByRole("row").filter({ hasText: DEPT });
  await expect(deptRows.filter({ hasText: ev.names.DEPARTMENT_UNARCHIVED })).toHaveCount(1);
  await expect(deptRows.filter({ hasText: ev.names.DEPARTMENT_ARCHIVED })).toHaveCount(1);
  await expect(deptRows.filter({ hasText: ev.names.DEPARTMENT_CREATED })).toHaveCount(1);
});

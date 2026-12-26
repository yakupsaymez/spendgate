import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { isolateAdminFixtures, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  adminRow,
  announced,
  login,
  logout,
  openDocument,
  openedDocumentId,
  sheet,
  tr,
  upload,
} from "./support/ui";

const a = tr.admin;
const run = Date.now().toString(36);
const DEPT = `Arge-${run}`;
const OP = { email: `op-${run}@test.local`, password: "first-pass-1234" };
const NEW_PASSWORD = "second-pass-5678";

test.beforeAll(async () => {
  await resetDocuments();
  await isolateAdminFixtures();
});

const rowOf = adminRow;

/**
 * Opens a row action's dialog; returns it and its confirm click. A pure confirmation starts on
 * Cancel (DESIGN §8.5); a form starts on its first field (§8.8).
 */
async function confirmRow(page: Page, row: string, action: string, title: string, ok: string) {
  // Two contexts are open: focus checks need this page in front.
  await page.bringToFront();
  await rowOf(page, row).getByRole("button", { name: action }).click();
  const dialog = page.getByRole("dialog", { name: title });
  const first =
    (await dialog.locator("input").count()) > 0 ? dialog.locator("input").first() : null;
  await expect(
    first ?? dialog.getByRole("button", { name: tr.common.actions.cancel.label }),
  ).toBeFocused();
  return {
    dialog,
    confirm: () => dialog.getByRole("button", { name: ok, exact: true }).click(),
  };
}

async function failedLogin(page: Page, password: string) {
  await page.getByLabel(tr.common.auth.email).fill(OP.email);
  await page.getByLabel(tr.common.auth.password).fill(password);
  await page.getByRole("button", { name: tr.common.actions.login.label }).click();
  await expect(page.getByRole("alert")).toHaveText(tr.common.auth.failed.credentials);
}

test("AC8.1–AC8.5: FINANCE runs departments and accounts from the Admin screen", async ({
  browser,
}) => {
  const fin = await (await browser.newContext()).newPage();
  const op = await (await browser.newContext()).newPage();

  // AC8.1: the Admin tab switches without a reload and survives F5.
  await login(fin, E2E_FINANCE);
  const adminTab = fin.getByRole("link", { name: tr.common.screens.admin });
  await adminTab.click();
  await expect(adminTab).toHaveAttribute("aria-current", "page");
  await fin.reload();
  await expect(fin.getByRole("link", { name: tr.common.screens.admin })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await fin.getByRole("button", { name: a.actions.newDepartment }).click();
  const deptDialog = fin.getByRole("dialog", { name: a.departmentForm.newTitle });
  await deptDialog.getByLabel(a.departmentForm.name).fill(DEPT);
  await deptDialog.getByLabel(a.departmentForm.approverEmail).fill(`approver-${run}@test.local`);
  await deptDialog.getByRole("button", { name: a.departmentForm.create, exact: true }).click();
  await announced(fin, a.done.departmentCreated);
  await expect(rowOf(fin, DEPT)).toContainText(a.status.active);

  await fin.getByRole("button", { name: a.actions.newUser }).click();
  const userDialog = fin.getByRole("dialog", { name: a.userForm.title });
  await userDialog.getByLabel(a.userForm.email).fill(OP.email);
  await userDialog.getByLabel(a.userForm.role).selectOption({ label: tr.common.roles.OPERATOR });
  await userDialog.getByLabel(a.userForm.password).fill(OP.password);
  await userDialog.getByRole("button", { name: a.userForm.ok, exact: true }).click();
  await announced(fin, a.done.userCreated);

  // The new operator signs in without any seed and uploads into the new department.
  await login(op, OP);
  await upload(op, "fatura-tutarli.pdf", DEPT);
  const docId = openedDocumentId(op);

  // AC8.5: a reset ends the open session; the old password fails, the new one works.
  const reset = await confirmRow(
    fin,
    OP.email,
    a.actions.resetPassword,
    a.passwordForm.title(OP.email),
    a.passwordForm.ok,
  );
  await reset.dialog.getByLabel(a.passwordForm.password).fill(NEW_PASSWORD);
  await reset.confirm();
  await announced(fin, a.done.passwordReset);
  await op.reload();
  await expect(op.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  await failedLogin(op, OP.password);
  await login(op, { email: OP.email, password: NEW_PASSWORD });

  // AC8.2: disabling drops the session at once and refuses the next login.
  const off = await confirmRow(
    fin,
    OP.email,
    a.actions.disable,
    a.disableForm.title(OP.email),
    a.disableForm.ok,
  );
  await off.confirm();
  await announced(fin, a.done.userDisabled);
  await expect(rowOf(fin, OP.email)).toContainText(a.status.disabled);
  await op.reload();
  await failedLogin(op, NEW_PASSWORD);

  // AC8.3: the seed FINANCE is the last active one; the dialog explains and nothing changes.
  const last = await confirmRow(
    fin,
    a.users.you(E2E_FINANCE.email),
    a.actions.disable,
    a.disableForm.title(E2E_FINANCE.email),
    a.disableForm.ok,
  );
  await last.confirm();
  await expect(last.dialog.getByRole("alert")).toContainText(
    tr.labels.errors.LAST_FINANCE_ADMIN.what,
  );
  await last.dialog.getByRole("button", { name: tr.common.actions.cancel.label }).click();
  await expect(rowOf(fin, a.users.you(E2E_FINANCE.email))).toContainText(a.status.active);

  // AC8.4: archiving closes the department to new documents; its history reads "(arşivli)".
  const arch = await confirmRow(
    fin,
    DEPT,
    a.actions.archive,
    a.archiveForm.title(DEPT),
    a.archiveForm.ok,
  );
  await arch.confirm();
  await announced(fin, a.done.departmentArchived);
  await expect(rowOf(fin, DEPT)).toContainText(a.status.archived);

  await login(op, E2E_OPERATOR);
  await op.getByRole("button", { name: tr.common.actions.openUpload.label }).click();
  const form = op.getByRole("form", { name: tr.documents.upload.title });
  const select = form.getByLabel(tr.documents.upload.department);
  await expect(select.locator("option", { hasText: "Operations" })).toHaveCount(1);
  await expect(select.locator("option", { hasText: DEPT })).toHaveCount(0);
  await op.keyboard.press("Escape");
  await openDocument(op, docId);
  await expect(sheet(op)).toContainText(a.archivedName(DEPT));
  await logout(op);

  // Back to the Budget tab without a reload.
  await fin.getByRole("link", { name: tr.common.screens.budget }).click();
  await expect(fin.getByRole("link", { name: tr.common.screens.budget })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(fin).not.toHaveURL(/view=admin/);
});

// Last in the file: while it runs, a second active FINANCE exists (AC8.3 above needs only one).
test("AC25.10: a FINANCE user who ends their own session reads why, in TR and EN", async ({
  page,
}) => {
  const own = { email: `fin-${run}@test.local`, password: "first-pass-1234" };
  const you = a.users.you(own.email);
  const alert = page.getByRole("alert");
  const green = "rgb(31, 77, 63)";
  const openAdmin = () => page.getByRole("link", { name: tr.common.screens.admin }).click();

  await login(page, E2E_FINANCE);
  await openAdmin();
  await page.getByRole("button", { name: a.actions.newUser }).click();
  const form = page.getByRole("dialog", { name: a.userForm.title });
  await form.getByLabel(a.userForm.email).fill(own.email);
  await form.getByLabel(a.userForm.role).selectOption({ label: tr.common.roles.FINANCE });
  await form.getByLabel(a.userForm.password).fill(own.password);
  await form.getByRole("button", { name: a.userForm.ok, exact: true }).click();
  await announced(page, a.done.userCreated);
  // Signing out by hand gives no reason: the user knows it.
  await logout(page);
  await expect(alert).toHaveCount(0);

  await login(page, own);
  await openAdmin();
  const { passwordForm: pw, disableForm: off } = a;
  const reset = await confirmRow(page, you, a.actions.resetPassword, pw.title(own.email), pw.ok);
  await reset.dialog.getByLabel(pw.password).fill(NEW_PASSWORD);
  await reset.confirm();
  await expect(alert).toHaveText("Şifreniz değişti; yeni şifreyle giriş yapın.");
  await expect(alert).toHaveCSS("color", green);

  await login(page, { email: own.email, password: NEW_PASSWORD });
  await openAdmin();
  const disable = await confirmRow(page, you, a.actions.disable, off.title(own.email), off.ok);
  await disable.confirm();
  await expect(alert).toHaveText("Hesabınız pasife alındı.");
  await expect(alert).toHaveCSS("color", green);
  await page.getByRole("button", { name: tr.common.lang.en }).click();
  await expect(alert).toHaveText("Your account was deactivated.");
});

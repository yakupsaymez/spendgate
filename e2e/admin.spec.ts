import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { isolateAdminFixtures, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  addDepartment,
  addUser,
  adminRow,
  departmentArea,
  departmentStep,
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
 * Opens an account's row and one of its steps; returns the area and its confirm click. A pure
 * confirmation starts on Cancel (DESIGN §8.5); a form starts on its password.
 */
async function userStep(page: Page, email: string, action: string, ok: string) {
  // Two contexts are open: focus checks need this page in front.
  const area = await departmentStep(page, email, action);
  const password = area.getByLabel(a.userForm.newPassword, { exact: true });
  await expect(
    (await password.count()) > 0
      ? password
      : area.getByRole("button", { name: tr.common.actions.cancel.label }),
  ).toBeFocused();
  return {
    area,
    password,
    done: area.getByRole("status"),
    confirm: () => area.getByRole("button", { name: ok, exact: true }).click(),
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

  await addDepartment(fin, DEPT, `approver-${run}@test.local`);
  await expect(rowOf(fin, DEPT).first()).not.toContainText(a.archivedName(DEPT));

  await addUser(fin, OP);

  // The new operator signs in without any seed and uploads into the new department.
  await login(op, OP);
  await upload(op, "fatura-tutarli.pdf", DEPT);
  const docId = openedDocumentId(op);

  // AC8.5: a reset ends the open session; the old password fails, the new one works.
  const steps = a.userSteps;
  const reset = await userStep(fin, OP.email, a.actions.resetPassword, steps.confirm.reset.ok);
  await reset.password.fill(NEW_PASSWORD);
  await reset.confirm();
  await expect(reset.done).toHaveText(steps.done.reset);
  await op.reload();
  await expect(op.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  await failedLogin(op, OP.password);
  await login(op, { email: OP.email, password: NEW_PASSWORD });

  // AC8.2: disabling drops the session at once and refuses the next login.
  const off = await userStep(fin, OP.email, a.actions.disable, steps.confirm.disable.ok);
  await off.confirm();
  await expect(off.done).toHaveText(steps.done.disable);
  await expect(rowOf(fin, OP.email).first()).toContainText(a.users.inactiveName(OP.email));
  await op.reload();
  await failedLogin(op, NEW_PASSWORD);

  // AC8.3: the seed FINANCE is the last active one; the button is closed and the row says why.
  await rowOf(fin, E2E_FINANCE.email).getByRole("button", { name: E2E_FINANCE.email }).click();
  const last = departmentArea(fin, E2E_FINANCE.email);
  await expect(last.getByRole("button", { name: a.actions.disable })).toBeDisabled();
  await expect(last).toContainText(a.users.lastFinance);

  // AC8.4: archiving closes the department to new documents; its history reads "(arşivli)".
  const arch = await departmentStep(fin, DEPT, a.actions.archive);
  await expect(arch.getByRole("button", { name: tr.common.actions.cancel.label })).toBeFocused();
  await arch
    .getByRole("button", { name: a.departmentSteps.confirm.archive.ok, exact: true })
    .click();
  await expect(arch.getByRole("status")).toHaveText(a.departmentSteps.done.archive);
  await expect(rowOf(fin, DEPT).first()).toContainText(a.archivedName(DEPT));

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
  await addUser(page, own, "FINANCE");
  // Signing out by hand gives no reason: the user knows it.
  await logout(page);
  await expect(alert).toHaveCount(0);

  await login(page, own);
  await openAdmin();
  const { resetOwn, disableOwn } = a.userSteps.confirm;
  await expect(rowOf(page, own.email)).toContainText(you);
  const reset = await userStep(page, own.email, a.actions.resetPassword, resetOwn.ok);
  await expect(reset.area).toContainText(resetOwn.question);
  await reset.password.fill(NEW_PASSWORD);
  await reset.confirm();
  await expect(alert).toHaveText("Şifreniz değişti; yeni şifreyle giriş yapın.");
  await expect(alert).toHaveCSS("color", green);

  await login(page, { email: own.email, password: NEW_PASSWORD });
  await openAdmin();
  const disable = await userStep(page, own.email, a.actions.disable, disableOwn.ok);
  await expect(disable.area).toContainText(disableOwn.question);
  await disable.confirm();
  await expect(alert).toHaveText("Hesabınız pasife alındı.");
  await expect(alert).toHaveCSS("color", green);
  await page.getByRole("button", { name: tr.common.lang.en }).click();
  await expect(alert).toHaveText("Your account was deactivated.");
});

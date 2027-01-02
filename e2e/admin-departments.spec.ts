import { E2E_FINANCE } from "../playwright.config";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { adminRow, announced, login, tr } from "./support/ui";

const a = tr.admin;
const f = a.departmentForm;
const run = Date.now().toString(36);

test.beforeAll(isolateAdminFixtures);

async function openAdmin(page: Page) {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
}

async function createDepartment(page: Page, name: string) {
  await page.getByRole("button", { name: a.actions.newDepartment }).click();
  const dialog = page.getByRole("dialog", { name: f.newTitle });
  await dialog.getByLabel(f.name).fill(name);
  await dialog.getByLabel(f.approverEmail).fill(`lead-${run}@test.local`);
  await dialog.getByRole("button", { name: f.create, exact: true }).click();
  await announced(page, a.done.departmentCreated);
}

async function openEdit(page: Page, name: string) {
  await page.bringToFront();
  await adminRow(page, name).getByRole("button", { name: a.actions.edit }).click();
  const dialog = page.getByRole("dialog", { name: f.editTitle(name) });
  await expect(dialog).toBeVisible();
  return {
    dialog,
    approver: dialog.getByLabel(f.approverEmail),
    save: () => dialog.getByRole("button", { name: f.save, exact: true }).click(),
  };
}

test("AC37.1: the second of two Finance sessions is not saved and is told why", async ({
  browser,
}) => {
  const name = `Cakisma-${run}`;
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await openAdmin(first);
  await createDepartment(first, name);
  await openAdmin(second);

  const mine = await openEdit(first, name);
  const theirs = await openEdit(second, name);
  await mine.approver.fill(`first-${run}@test.local`);
  await mine.save();
  await announced(first, a.done.departmentSaved);

  await second.bringToFront();
  await theirs.approver.fill(`second-${run}@test.local`);
  await theirs.save();
  await expect(theirs.dialog.getByRole("alert")).toContainText(
    tr.labels.errors.DEPARTMENT_CHANGED.what,
  );

  // The refused form reloads the list: closing and reopening starts from the saved state.
  await theirs.dialog.getByRole("button", { name: tr.common.actions.cancel.label }).click();
  await expect(adminRow(second, name)).toContainText(`first-${run}@test.local`);
  const again = await openEdit(second, name);
  await expect(again.approver).toHaveValue(`first-${run}@test.local`);
  await again.approver.fill(`second-${run}@test.local`);
  await again.save();
  await announced(second, a.done.departmentSaved);
});

test("AC37.1: after one's own save the form opens with it, even while the list is late", async ({
  page,
}) => {
  const name = `Gecikme-${run}`;
  await openAdmin(page);
  await createDepartment(page, name);
  await expect(adminRow(page, name)).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/admin/departments", async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });

  const once = await openEdit(page, name);
  await once.approver.fill(`once-${run}@test.local`);
  await once.save();
  await announced(page, a.done.departmentSaved);

  const twice = await openEdit(page, name);
  await expect(twice.approver).toHaveValue(`once-${run}@test.local`);
  await twice.approver.fill(`twice-${run}@test.local`);
  await twice.save();
  await announced(page, a.done.departmentSaved);
  await expect(twice.dialog).toHaveCount(0);
  release();
});

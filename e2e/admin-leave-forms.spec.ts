import { tr } from "../src/client/i18n/dictionary";
import { cancelIn, openAdmin } from "./support/admin-departments";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import { addDepartment, addUser, departmentArea, departmentStep, fromBar } from "./support/ui";

const a = tr.admin;
const s = a.userSteps;
const l = tr.common.leave;
const run = Date.now().toString(36);

test.beforeAll(isolateAdminFixtures);

const asked = (page: Page) => page.getByRole("alertdialog");
const budgetLink = (page: Page) =>
  page.getByRole("link", { name: tr.common.screens.budget, exact: true });
const adminLink = (page: Page) => page.getByRole("link", { name: tr.common.screens.admin });

/** The strip's pages and "Çıkış yap" both ask, and "Forma dön" goes back to what was typed. */
async function asksAndStays(page: Page, count: number, fields: [Locator, string][]) {
  const signOut = page.getByRole("button", { name: tr.common.actions.logout.label, exact: true });
  const ways: [string, () => Promise<unknown>][] = [
    ["Bütçe", () => budgetLink(page).click()],
    ["Çıkış yap", () => fromBar(page, signOut)],
  ];
  for (const [way, leave] of ways) {
    await leave();
    await expect(asked(page), way).toContainText(`${l.question} ${l.unsaved(count)}`);
    await asked(page).getByRole("button", { name: l.stay }).click();
    await expect(asked(page), way).toHaveCount(0);
    for (const [field, value] of fields) await expect(field, way).toHaveValue(value);
    await expect(fields[0]?.[0] as Locator, way).toBeFocused();
    await expect(page, way).toHaveURL(/view=admin/);
  }
}

async function leavesUnasked(page: Page) {
  await budgetLink(page).click();
  await expect(page).not.toHaveURL(/view=admin/);
  await expect(asked(page)).toHaveCount(0);
  await adminLink(page).click();
}

test("AC37.8: a typed password asks, for a reset and for reopening", async ({ page }) => {
  const email = `sifre-${run}@test.local`;
  await openAdmin(page);
  await addUser(page, { email, password: "first-pass-1234" });

  const typeInto = async (action: string) => {
    const area = await departmentStep(page, email, action);
    const field = area.getByLabel(a.userForm.newPassword, { exact: true });
    await field.fill("second-pass-5678");
    await asksAndStays(page, 1, [[field, "second-pass-5678"]]);
    await cancelIn(area).click();
  };
  await typeInto(a.actions.resetPassword);

  // A confirmation holds nothing typed.
  await departmentStep(page, email, a.actions.disable);
  await leavesUnasked(page);

  const area = await departmentStep(page, email, a.actions.disable);
  await area.getByRole("button", { name: s.confirm.disable.ok, exact: true }).click();
  await expect(area.getByRole("status")).toHaveText(s.done.disable);
  await typeInto(a.actions.enable);
});

test("AC37.8: a typed new department asks; an archive question does not", async ({ page }) => {
  const name = `YeniSor-${run}`;
  const approver = `lead-forms-${run}@test.local`;
  await openAdmin(page);

  await page.getByRole("button", { name: a.actions.newDepartment, exact: true }).click();
  const form = departmentArea(page, a.departmentForm.newTitle);
  const nameField = form.getByLabel(a.departmentForm.name);
  const approverField = form.getByLabel(a.departmentForm.approverEmail);
  await nameField.fill(name);
  await approverField.fill(approver);
  await asksAndStays(page, 2, [
    [nameField, name],
    [approverField, approver],
  ]);
  await cancelIn(form).click();

  await addDepartment(page, name, approver);
  await departmentStep(page, name, a.actions.archive);
  await leavesUnasked(page);
});

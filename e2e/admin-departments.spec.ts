import { cancelIn, newButton, openAdmin, openEdit } from "./support/admin-departments";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { addDepartment, adminRow, departmentArea, openDepartmentRow, tr } from "./support/ui";

const a = tr.admin;
const f = a.departmentForm;
const s = a.departmentSteps;
const run = Date.now().toString(36);
const lead = `lead-${run}@test.local`;

test.beforeAll(isolateAdminFixtures);

/** Counts the updates that leave the browser. */
function countPuts(page: Page) {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/admin/departments/")) seen.push(r.url());
  });
  return seen;
}

test("AC37.1: the second of two Finance sessions is not saved and is told why", async ({
  browser,
}) => {
  const name = `Cakisma-${run}`;
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await openAdmin(first);
  await addDepartment(first, name, lead);
  await openAdmin(second);

  const mine = await openEdit(first, name);
  const theirs = await openEdit(second, name);
  await mine.approver.fill(`first-${run}@test.local`);
  await mine.save.click();
  await expect(mine.status).toHaveText(s.done.edit);

  await second.bringToFront();
  await theirs.approver.fill(`second-${run}@test.local`);
  await theirs.save.click();
  await expect(theirs.status).toHaveText("Kaydedilmedi; departman bu arada değişmiş.");

  // The row shows the saved state; the form stays as it was typed and can only be closed.
  await expect(adminRow(second, name).first()).toContainText(`first-${run}@test.local`);
  await expect(theirs.approver).toHaveValue(`second-${run}@test.local`);
  await expect(theirs.approver).toBeDisabled();
  await expect(theirs.save).toBeDisabled();
  await expect(cancelIn(theirs.area)).toBeFocused();
  await cancelIn(theirs.area).click();
  await expect(theirs.approver).toHaveCount(0);

  const again = await openEdit(second, name);
  await expect(again.approver).toHaveValue(`first-${run}@test.local`);
  await again.approver.fill(`second-${run}@test.local`);
  await again.save.click();
  await expect(again.status).toHaveText(s.done.edit);
});

test("AC37.1: after one's own save the form opens with it, even while the list is late", async ({
  page,
}) => {
  const name = `Gecikme-${run}`;
  await openAdmin(page);
  await addDepartment(page, name, lead);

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
  await once.save.click();
  await expect(once.status).toHaveText(s.done.edit);

  const twice = await openEdit(page, name);
  await expect(twice.approver).toHaveValue(`once-${run}@test.local`);
  await twice.approver.fill(`twice-${run}@test.local`);
  await twice.save.click();
  await expect(twice.status).toHaveText(s.done.edit);
  await expect(twice.approver).toHaveCount(0);
  release();
});

test("AC37.2: with nothing changed Save is off and no request leaves", async ({ page }) => {
  const name = `Degismez-${run}`;
  await openAdmin(page);
  await addDepartment(page, name, lead);
  const puts = countPuts(page);
  const form = await openEdit(page, name);

  await expect(form.name).toBeFocused();
  await expect(form.save).toBeDisabled();
  await form.name.fill(`  ${name}  `);
  await form.approver.fill(lead.toUpperCase());
  await expect(form.save).toBeDisabled();
  await form.approver.press("Enter");

  await form.approver.fill(`other-${run}@test.local`);
  await expect(form.save).toBeEnabled();
  await expect(form.area).toContainText(a.departmentNotes.moved);
  await form.approver.fill(lead);
  await expect(form.save).toBeDisabled();
  await expect(form.area).not.toContainText(a.departmentNotes.moved);
  expect(puts).toEqual([]);
});

test("AC37.5: a field's error stands under the field and goes when it is typed in", async ({
  page,
}) => {
  const name = `Hata-${run}`;
  await openAdmin(page);
  await addDepartment(page, name, lead);
  const puts = countPuts(page);
  const form = await openEdit(page, name);

  await form.backup.fill(lead.toUpperCase());
  await form.save.click();
  await expect(form.backup).toHaveAccessibleDescription(a.fieldErrors.sameAsApprover);
  await expect(form.backup).toHaveAttribute("aria-invalid", "true");
  await expect(form.backup).toBeFocused();
  expect(puts).toEqual([]);

  await form.backup.fill("");
  await expect(form.backup).toHaveAttribute("aria-invalid", "false");
  await expect(form.backup).toHaveAccessibleDescription(f.backupHint);

  await form.name.fill("   ");
  await form.approver.fill("lojistik.onay@ornek");
  await form.save.click();
  await expect(form.name).toHaveAccessibleDescription(a.fieldErrors.nameRequired);
  await expect(form.approver).toHaveAccessibleDescription(a.fieldErrors.emailInvalid);
  await expect(form.name).toBeFocused();
  await form.approver.fill("");
  await form.save.click();
  await expect(form.approver).toHaveAccessibleDescription(a.fieldErrors.emailRequired);

  // The counter comes after four fifths of the limit.
  await form.name.fill("x".repeat(79));
  await expect(form.area).not.toContainText("/ 100");
  await form.name.fill("x".repeat(80));
  await expect(form.area).toContainText("80 / 100");

  // The server knows the names: "Operations" is taken.
  await form.name.fill("operations");
  await form.approver.fill(lead);
  await form.save.click();
  await expect(form.name).toHaveAccessibleDescription(a.fieldErrors.nameTaken);
  await expect(form.name).toBeFocused();
  await expect(form.save).toBeEnabled();
});

test("while a save runs, nothing can be pressed, closed or opened", async ({ page }) => {
  const name = `Suren-${run}`;
  await openAdmin(page);
  await addDepartment(page, name, lead);
  const form = await openEdit(page, name);

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/admin/departments/*", async (route) => {
    await held;
    await route.continue();
  });
  await form.approver.fill(`slow-${run}@test.local`);
  await form.save.click();

  await expect(form.status).toHaveText(s.running.edit);
  for (const control of [form.save, cancelIn(form.area), form.name, form.approver, form.backup]) {
    await expect(control).toBeDisabled();
  }
  await expect(newButton(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await adminRow(page, "Operations").first().click();
  await expect(form.approver).toBeVisible();

  release();
  await expect(form.status).toHaveText(s.done.edit);
  await expect(newButton(page)).toBeEnabled();
  await expect(adminRow(page, name).getByRole("button", { name })).toBeFocused();
});

test("the keyboard opens a row; Escape closes the form, then the row", async ({ page }) => {
  await openAdmin(page);
  const row = adminRow(page, "Operations").getByRole("button", { name: "Operations" });
  const area = departmentArea(page, "Operations");
  await row.focus();
  await row.press("Enter");
  await expect(row).toHaveAttribute("aria-expanded", "true");

  const edit = area.getByRole("button", { name: a.actions.edit });
  await edit.click();
  await expect(area.getByLabel(f.name)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(area).toHaveCount(0);
  await expect(row).toBeFocused();

  await newButton(page).click();
  const fresh = departmentArea(page, f.newTitle);
  await expect(fresh.getByLabel(f.name)).toBeFocused();
  await cancelIn(fresh).click();
  await expect(newButton(page)).toBeFocused();

  // One thing open at a time.
  await openDepartmentRow(page, "Operations");
  await newButton(page).click();
  await expect(area).toHaveCount(0);
});

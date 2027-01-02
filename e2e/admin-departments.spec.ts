import { E2E_FINANCE } from "../playwright.config";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  addDepartment,
  adminRow,
  departmentArea,
  departmentStep,
  login,
  openDepartmentRow,
  tr,
} from "./support/ui";

const a = tr.admin;
const f = a.departmentForm;
const s = a.departmentSteps;
const run = Date.now().toString(36);
const lead = `lead-${run}@test.local`;

test.beforeAll(isolateAdminFixtures);

async function openAdmin(page: Page) {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
}

const newButton = (page: Page) => page.getByRole("button", { name: a.actions.newDepartment });
const cancelIn = (area: ReturnType<typeof departmentArea>) =>
  area.getByRole("button", { name: tr.common.actions.cancel.label });

async function openEdit(page: Page, name: string) {
  const area = await departmentStep(page, name, a.actions.edit);
  return {
    area,
    name: area.getByLabel(f.name),
    approver: area.getByLabel(f.approverEmail),
    backup: area.getByLabel(f.backupEmail),
    status: area.getByRole("status").last(),
    save: area.getByRole("button", { name: f.save, exact: true }),
  };
}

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

test("a department archived or restored meanwhile: the step says so and only closes", async ({
  browser,
}) => {
  const name = `Arsiv-${run}`;
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await openAdmin(first);
  await addDepartment(first, name, lead);
  await openAdmin(second);
  const act = async (page: Page, action: string, ok: string) => {
    const area = await departmentStep(page, name, action);
    await expect(cancelIn(area)).toBeFocused();
    await area.getByRole("button", { name: ok, exact: true }).click();
    return area;
  };

  const form = await openEdit(second, name);
  await form.approver.fill(`late-${run}@test.local`);
  const mine = await act(first, a.actions.archive, a.departmentSteps.confirm.archive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.archive);
  await expect(adminRow(first, name).first()).toContainText(a.archivedName(name));

  await second.bringToFront();
  await form.save.click();
  await expect(form.status).toHaveText(s.meanwhile.editArchived);
  await expect(adminRow(second, name).first()).toContainText(a.archivedName(name));
  await expect(form.save).toBeDisabled();
  await cancelIn(form.area).click();

  // The other way round: second asks to restore what first has already restored.
  const theirs = await departmentStep(second, name, a.actions.unarchive);
  await expect(theirs).toContainText(s.confirm.unarchive.question);
  await act(first, a.actions.unarchive, s.confirm.unarchive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.unarchive);
  await second.bringToFront();
  await theirs.getByRole("button", { name: s.confirm.unarchive.ok, exact: true }).click();
  await expect(theirs.getByRole("status")).toHaveText(s.meanwhile.unarchiveActive);
  await cancelIn(theirs).click();

  // And archive what is already archived.
  const again = await departmentStep(second, name, a.actions.archive);
  await act(first, a.actions.archive, s.confirm.archive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.archive);
  await second.bringToFront();
  await again.getByRole("button", { name: s.confirm.archive.ok, exact: true }).click();
  await expect(again.getByRole("status")).toHaveText(s.meanwhile.archiveArchived);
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

test("no answer leaves one way out; a clear refusal says its own sentence", async ({ page }) => {
  const name = `Yanitsiz-${run}`;
  await openAdmin(page);
  await addDepartment(page, name, lead);
  const refresh = page.getByRole("button", { name: a.refresh });
  const answers = (status: number, error: string) =>
    page.route("**/admin/departments/*", (route) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error }) }),
    );

  await answers(403, "FORBIDDEN");
  const form = await openEdit(page, name);
  await form.approver.fill(`refused-${run}@test.local`);
  await form.save.click();
  await expect(form.status).toHaveText(tr.labels.errors.FORBIDDEN.what);
  await expect(form.save).toBeEnabled();
  await expect(refresh).toHaveCount(0);
  await page.unroute("**/admin/departments/*");

  await page.route("**/admin/departments/*", (route) => route.abort());
  await form.save.click();
  await expect(form.status).toHaveText(s.noAnswer.edit);
  await expect(refresh).toBeFocused();
  await expect(form.save).toHaveCount(0);
  await expect(cancelIn(form.area)).toHaveCount(0);
  await expect(newButton(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(form.approver).toBeDisabled();
  await page.unroute("**/admin/departments/*");
  await refresh.click();
  await expect(form.area).toHaveCount(0);
  await expect(newButton(page)).toBeEnabled();
  await expect(page.getByRole("heading", { level: 1, name: a.title })).toBeFocused();

  await page.route("**/admin/departments/*/archive", (route) =>
    route.fulfill({ status: 502, body: "" }),
  );
  const archive = await departmentStep(page, name, a.actions.archive);
  await archive.getByRole("button", { name: s.confirm.archive.ok, exact: true }).click();
  await expect(archive.getByRole("status")).toHaveText(s.noAnswer.archive);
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

/** Yönetim's department rows when someone else got there first, or an answer does not come back. */

import { cancelIn, newButton, openAdmin, openEdit } from "./support/admin-departments";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { addDepartment, adminRow, departmentArea, departmentStep, tr } from "./support/ui";

const a = tr.admin;
const s = a.departmentSteps;
const run = Date.now().toString(36);
const lead = `lead-${run}@test.local`;

test.beforeAll(isolateAdminFixtures);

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
  // The button that opened the step is gone with the state it belonged to: the row takes over.
  const closesToRow = async (area: ReturnType<typeof departmentArea>) => {
    await cancelIn(area).click();
    await expect(adminRow(second, name).getByRole("button", { name })).toBeFocused();
    await second.keyboard.press("Escape");
    await expect(departmentArea(second, name)).toHaveCount(0);
  };

  const form = await openEdit(second, name);
  await form.approver.fill(`late-${run}@test.local`);
  const mine = await act(first, a.actions.archive, s.confirm.archive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.archive);
  await expect(adminRow(first, name).first()).toContainText(a.archivedName(name));

  await second.bringToFront();
  await form.save.click();
  await expect(form.status).toHaveText(s.meanwhile.editArchived);
  await expect(adminRow(second, name).first()).toContainText(a.archivedName(name));
  await expect(form.save).toBeDisabled();
  await closesToRow(form.area);

  // The other way round: second asks to restore what first has already restored.
  const theirs = await departmentStep(second, name, a.actions.unarchive);
  await expect(theirs).toContainText(s.confirm.unarchive.question);
  await act(first, a.actions.unarchive, s.confirm.unarchive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.unarchive);
  await second.bringToFront();
  await theirs.getByRole("button", { name: s.confirm.unarchive.ok, exact: true }).click();
  await expect(theirs.getByRole("status")).toHaveText(s.meanwhile.unarchiveActive);
  await closesToRow(theirs);

  // And archive what is already archived.
  const again = await departmentStep(second, name, a.actions.archive);
  await act(first, a.actions.archive, s.confirm.archive.ok);
  await expect(mine.getByRole("status")).toHaveText(s.done.archive);
  await second.bringToFront();
  await again.getByRole("button", { name: s.confirm.archive.ok, exact: true }).click();
  await expect(again.getByRole("status")).toHaveText(s.meanwhile.archiveArchived);
  await expect(adminRow(second, name).first()).toContainText(a.archivedName(name));
  await closesToRow(again);
});

test("a button that goes when the late list arrives hands its focus to the row", async ({
  browser,
}) => {
  const name = `Gec-${run}`;
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await openAdmin(first);
  await addDepartment(first, name, lead);
  await openAdmin(second);
  const form = await openEdit(second, name);
  await form.approver.fill(`late-${run}@test.local`);

  const mine = await departmentStep(first, name, a.actions.archive);
  await mine.getByRole("button", { name: s.confirm.archive.ok, exact: true }).click();
  await expect(mine.getByRole("status")).toHaveText(s.done.archive);

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await second.route("**/admin/departments", async (route) => {
    await held;
    await route.continue();
  });
  await second.bringToFront();
  await form.save.click();
  await expect(form.status).toHaveText(s.meanwhile.editArchived);
  await cancelIn(form.area).click();
  await expect(form.area.getByRole("button", { name: a.actions.edit })).toBeFocused();
  release();
  await expect(form.area.getByRole("button", { name: a.actions.unarchive })).toBeVisible();
  await expect(adminRow(second, name).getByRole("button", { name })).toBeFocused();
});

test("a list that cannot be fetched again says so above the rows it had", async ({ page }) => {
  const name = `Bayat-${run}`;
  const saved = `saved-${run}@test.local`;
  await openAdmin(page);
  await addDepartment(page, name, lead);
  const form = await openEdit(page, name);
  await form.approver.fill(saved);

  // The save reaches the server, its answer does not come back, and the line stays down.
  await page.route("**/admin/departments/*", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.route("**/admin/departments", (route) => route.abort());
  await form.save.click();
  await expect(form.status).toHaveText(s.noAnswer.edit);
  await page.getByRole("button", { name: a.refresh }).click();

  const section = page.getByRole("region", { name: a.departments.title });
  const failed = section.getByRole("alert");
  await expect(failed).toContainText(a.departments.failed);
  await expect(adminRow(page, name).first()).toContainText(lead);

  await page.unroute("**/admin/departments");
  await failed.getByRole("button", { name: tr.common.actions.retry.label }).click();
  await expect(adminRow(page, name).first()).toContainText(saved);
  await expect(failed).toHaveCount(0);
  await expect(section.getByRole("heading", { name: a.departments.title })).toBeFocused();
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

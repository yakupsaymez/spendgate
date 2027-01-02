import { E2E_FINANCE } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { cancelIn, openAdmin, openEdit } from "./support/admin-departments";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { accountMenu, adminRow, departmentArea, fromBar, tr } from "./support/ui";

const { en } = DICTIONARIES;
const a = tr.admin;
const l = tr.common.leave;
const run = Date.now().toString(36);
const approver = `lead-${run}@test.local`;

test.beforeAll(isolateAdminFixtures);

const asked = (page: Page) => page.getByRole("alertdialog");
const budgetLink = (page: Page) =>
  page.getByRole("link", { name: tr.common.screens.budget, exact: true });
const signOut = (page: Page) =>
  page.getByRole("button", { name: tr.common.actions.logout.label, exact: true });
const newDepartment = (page: Page) =>
  page.getByRole("button", { name: a.actions.newDepartment, exact: true });
const newUser = (page: Page) => page.getByRole("button", { name: a.actions.newUser, exact: true });
const palette = (page: Page) => page.getByRole("dialog", { name: tr.keys.palette.title });

async function fromPalette(page: Page, option: string) {
  await page.keyboard.press("Control+k");
  await palette(page).getByRole("option", { name: option, exact: true }).click();
}

/** A department made through the API with the page's own session, then shown by a reload. */
async function department(page: Page, name: string) {
  const json = { name, approverEmail: approver, backupApproverEmail: null };
  const res = await page.request.post("/admin/departments", { data: json });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await page.reload();
  await expect(adminRow(page, name)).toBeVisible();
  return { id, json };
}

async function dirtyEdit(page: Page, name: string) {
  const form = await openEdit(page, name);
  await form.approver.fill(`new-${run}@test.local`);
  return form;
}

test("AC37.8: every way out of a typed form asks in the same window", async ({ page }) => {
  const name = `Ayril-${run}`;
  const other = `Obur-${run}`;
  await openAdmin(page);
  await department(page, other);
  await department(page, name);
  const form = await dirtyEdit(page, name);

  const ways: [string, () => Promise<unknown>][] = [
    ["Bütçe", () => budgetLink(page).click()],
    ["Çıkış yap", () => fromBar(page, signOut(page))],
    ["palette Bütçe", () => fromPalette(page, tr.common.screens.budget)],
    ["palette department", () => fromPalette(page, a.actions.newDepartment)],
    ["palette user", () => fromPalette(page, a.actions.newUser)],
    ["another row", () => adminRow(page, other).getByRole("button", { name: other }).click()],
    ["its own row", () => adminRow(page, name).getByRole("button", { name }).click()],
    ["Yeni departman", () => newDepartment(page).click()],
    ["Yeni kullanıcı", () => newUser(page).click()],
  ];
  for (const [way, leave] of ways) {
    await leave();
    await expect(asked(page), way).toContainText(`${l.question} ${l.unsaved(1)}`);
    const stay = asked(page).getByRole("button", { name: l.stay });
    await expect(stay, way).toBeFocused();
    await stay.click();
    await expect(asked(page), way).toHaveCount(0);
    await expect(form.approver, way).toHaveValue(`new-${run}@test.local`);
    await expect(form.approver, way).toBeFocused();
    await expect(page, way).toHaveURL(/view=admin/);
  }

  // Escape is "back to the form" too, and leaves the step open.
  await budgetLink(page).click();
  await expect(asked(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(asked(page)).toHaveCount(0);
  await expect(form.approver).toHaveValue(`new-${run}@test.local`);
});

test('AC37.8: "Sil ve çık" does what was pressed', async ({ page }) => {
  const name = `Sil-${run}`;
  const other = `SilObur-${run}`;
  const discard = () => asked(page).getByRole("button", { name: l.discard }).click();
  await openAdmin(page);
  await department(page, other);
  await department(page, name);

  await dirtyEdit(page, name);
  await adminRow(page, other).getByRole("button", { name: other }).click();
  await discard();
  await expect(departmentArea(page, other)).toBeVisible();
  const reopened = await openEdit(page, name);
  await expect(reopened.approver).toHaveValue(approver);

  await reopened.approver.fill(`new-${run}@test.local`);
  await fromPalette(page, a.actions.newUser);
  await discard();
  await expect(departmentArea(page, a.userForm.newTitle)).toBeVisible();

  // A new account counts what is written; the role does not count.
  const user = departmentArea(page, a.userForm.newTitle);
  await user.getByLabel(a.userForm.email).fill(`x-${run}@test.local`);
  await user.getByLabel(a.userForm.password, { exact: true }).fill("first-pass-1234");
  await budgetLink(page).click();
  await expect(asked(page)).toContainText(l.unsaved(2));
  await discard();
  await expect(page).not.toHaveURL(/view=admin/);

  await page.getByRole("link", { name: tr.common.screens.admin }).click();
  await dirtyEdit(page, name);
  await fromBar(page, signOut(page));
  await discard();
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
});

test("AC37.8: the language keeps what is typed; a reload warns", async ({ page }) => {
  const name = `Dilde-${run}`;
  await openAdmin(page);
  await department(page, name);
  await dirtyEdit(page, name);

  await fromBar(page, page.getByRole("button", { name: tr.common.lang.en }));
  const area = departmentArea(page, name);
  await expect(area.getByLabel(en.admin.departmentForm.approverEmail)).toHaveValue(
    `new-${run}@test.local`,
  );
  await page.getByRole("link", { name: en.common.screens.budget }).click();
  await expect(asked(page)).toContainText(
    `${en.common.leave.question} ${en.common.leave.unsaved(1)}`,
  );
  await asked(page).getByRole("button", { name: en.common.leave.stay }).click();
  await fromBar(page, page.getByRole("button", { name: en.common.lang.tr }));

  const warned: string[] = [];
  page.once("dialog", (dialog) => {
    warned.push(dialog.type());
    void dialog.accept();
  });
  await page.reload();
  expect(warned).toEqual(["beforeunload"]);
});

test("AC37.8: nothing typed, nothing asked", async ({ page }) => {
  const name = `Bos-${run}`;
  await openAdmin(page);
  await department(page, name);

  const form = await openEdit(page, name);
  // Spaces and capitals in an address are no change.
  await form.approver.fill(approver.toUpperCase());
  await newUser(page).click();
  await expect(departmentArea(page, a.userForm.newTitle)).toBeVisible();
  await expect(asked(page)).toHaveCount(0);

  await newDepartment(page).click();
  await expect(departmentArea(page, a.departmentForm.newTitle)).toBeVisible();
  await budgetLink(page).click();
  await expect(page).not.toHaveURL(/view=admin/);
  await expect(asked(page)).toHaveCount(0);
});

test("AC37.8: while a request runs, no way leads out", async ({ page }) => {
  const name = `Surer-${run}`;
  await openAdmin(page);
  await department(page, name);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/admin\/departments\/[^/]+$/, async (route) => {
    await held;
    await route.continue();
  });
  const form = await dirtyEdit(page, name);
  await form.save.click();
  await expect(form.status).toHaveText(a.departmentSteps.running.edit);

  await budgetLink(page).click({ force: true });
  await expect(page).toHaveURL(/view=admin/);
  await page.keyboard.press("Control+k");
  await expect(palette(page)).toHaveCount(0);
  await page.getByRole("button", { name: new RegExp(`^${tr.common.search}`) }).click({
    force: true,
  });
  await expect(palette(page)).toHaveCount(0);
  await accountMenu(page).click();
  await expect(signOut(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(signOut(page)).toHaveCount(0);
  await expect(accountMenu(page)).toBeFocused();
  await expect(asked(page)).toHaveCount(0);

  release();
  // The form has closed, so the row's actions hold the only status.
  await expect(departmentArea(page, name).getByRole("status").last()).toHaveText(
    a.departmentSteps.done.edit,
  );
  await budgetLink(page).click();
  await expect(page).not.toHaveURL(/view=admin/);
});

test("AC37.8: Escape closes the account menu and leaves the typed form", async ({ page }) => {
  const name = `Menu-${run}`;
  await openAdmin(page);
  await department(page, name);
  const form = await dirtyEdit(page, name);

  await accountMenu(page).click();
  await expect(signOut(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(signOut(page)).toHaveCount(0);
  await expect(accountMenu(page)).toBeFocused();
  await expect(form.approver).toHaveValue(`new-${run}@test.local`);
  await expect(asked(page)).toHaveCount(0);
});

test("AC37.8: a step that can only be closed asks nothing", async ({ page }) => {
  const name = `Arada-${run}`;
  await openAdmin(page);
  const { id, json } = await department(page, name);
  const form = await dirtyEdit(page, name);
  const put = await page.request.put(`/admin/departments/${id}`, {
    data: { ...json, approverEmail: `else-${run}@test.local`, expected: json },
  });
  expect(put.status()).toBe(200);
  await form.save.click();
  await expect(form.status).toHaveText(a.departmentSteps.meanwhile.editChanged);
  await newUser(page).click();
  await expect(departmentArea(page, a.userForm.newTitle)).toBeVisible();
  await expect(asked(page)).toHaveCount(0);
  await cancelIn(departmentArea(page, a.userForm.newTitle)).click();

  await page.route(/\/admin\/departments\/[^/]+$/, (route) => route.abort());
  const again = await dirtyEdit(page, name);
  await again.save.click();
  await expect(again.status).toHaveText(a.departmentSteps.noAnswer.edit);
  await budgetLink(page).click();
  await expect(page).not.toHaveURL(/view=admin/);
  await expect(asked(page)).toHaveCount(0);
});

test("the strip: skip link, account menu, and help without its button", async ({ page }) => {
  await openAdmin(page);
  const bar = page.getByRole("banner");
  await expect(page.getByRole("link", { name: tr.common.skipToContent })).toHaveAttribute(
    "href",
    "#main",
  );
  await expect(bar.getByRole("button", { name: tr.common.shortcuts })).toHaveCount(0);
  await expect(signOut(page)).toHaveCount(0);

  await accountMenu(page).click();
  const menu = bar.getByRole("group", { name: tr.common.account.label });
  await expect(menu).toContainText(E2E_FINANCE.email);
  await expect(menu).toContainText(tr.common.account.role(tr.common.roles.FINANCE));
  await expect(menu.getByRole("button", { pressed: true })).toHaveText(tr.common.lang.tr);
  // A press outside closes it.
  await page.getByRole("heading", { name: a.departments.title }).click();
  await expect(menu).toHaveCount(0);

  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the page's title is seen under the strip, in line with the sections", async ({ page }) => {
  await openAdmin(page);
  const title = page.getByRole("heading", { level: 1, name: a.title, exact: true });
  const section = page.getByRole("heading", { level: 2, name: a.departments.title });
  await expect(title).not.toHaveClass(/visually-hidden/);
  await expect(title).toHaveCSS("font-size", "22px");
  await expect(title).toHaveCSS("font-weight", "600");
  for (const { width, side } of [
    { width: 375, side: 16 },
    { width: 768, side: 24 },
    { width: 1440, side: 24 },
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(title).toHaveCSS("padding", `18px ${side}px 0px`);
    const [strip, box, below] = [
      await page.getByRole("banner").boundingBox(),
      await title.boundingBox(),
      await section.boundingBox(),
    ];
    // A box hidden for screen readers only is 1 px and still counts as visible.
    expect(box?.width, `width at ${width}`).toBe(width);
    expect(box?.height, `height at ${width}`).toBeGreaterThan(18 + 22);
    expect(box?.y, `top at ${width}`).toBeCloseTo((strip?.y ?? 0) + (strip?.height ?? 0), 0);
    expect(below?.x, `section at ${width}`).toBe(side);
    expect(below?.y, `section at ${width}`).toBeGreaterThan((box?.y ?? 0) + (box?.height ?? 0));
  }
});

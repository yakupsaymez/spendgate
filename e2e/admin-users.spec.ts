import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  addUser,
  adminRow,
  departmentArea as areaOf,
  login,
  departmentStep as rowStep,
  tr,
} from "./support/ui";

const a = tr.admin;
const s = a.userSteps;
const f = a.userForm;
const run = Date.now().toString(36);
const password = "first-pass-1234";
const account = (name: string) => ({ email: `${name}-${run}@test.local`, password });

test.beforeEach(isolateAdminFixtures);

async function openAdmin(page: Page) {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
}

const section = (page: Page, name: string) =>
  page.getByRole("region", { name: new RegExp(`^${name}`) });
const newUser = (page: Page) => page.getByRole("button", { name: a.actions.newUser });
const button = (area: ReturnType<typeof areaOf>, name: string) =>
  area.getByRole("button", { name, exact: true });
const cancel = (area: ReturnType<typeof areaOf>) => button(area, tr.common.actions.cancel.label);

test("AC37.6: the last active FINANCE account cannot be deactivated, and the row says why", async ({
  page,
}) => {
  await openAdmin(page);
  await adminRow(page, E2E_FINANCE.email).getByRole("button", { name: E2E_FINANCE.email }).click();
  const area = areaOf(page, E2E_FINANCE.email);
  await expect(button(area, a.actions.disable)).toBeDisabled();
  await expect(area).toContainText(a.users.lastFinance);
  await expect(button(area, a.actions.resetPassword)).toBeEnabled();

  // With a second active one there is nothing to say.
  await addUser(page, account("second"), "FINANCE");
  await adminRow(page, E2E_FINANCE.email).getByRole("button", { name: E2E_FINANCE.email }).click();
  await expect(button(area, a.actions.disable)).toBeEnabled();
  await expect(area).not.toContainText(a.users.lastFinance);
});

const LISTS = [
  { title: a.departments.title, url: /\/admin\/departments$/, failed: a.departments.failed },
  { title: a.users.title, url: /\/admin\/users$/, failed: a.users.failed },
  { title: a.events.title, url: /\/admin\/events\?/, failed: a.events.failed },
];

for (const cut of LISTS) {
  test(`AC37.7: without ${cut.title} the other two sections work`, async ({ page }) => {
    await openAdmin(page);
    // The event log draws a table only when it holds something.
    await addUser(page, account(`cut-${LISTS.indexOf(cut)}`));
    await page.route(cut.url, (route) => route.abort());
    await page.reload();

    const broken = section(page, cut.title);
    await expect(broken.getByRole("alert")).toContainText(cut.failed);
    await expect(broken.getByRole("table")).toHaveCount(0);
    for (const other of LISTS.filter((l) => l !== cut)) {
      await expect(section(page, other.title).getByRole("table")).toBeVisible();
      await expect(section(page, other.title).getByRole("alert")).toHaveCount(0);
    }
    // A section that has not arrived offers nothing new.
    const add = {
      [a.departments.title]: page.getByRole("button", { name: a.actions.newDepartment }),
      [a.users.title]: newUser(page),
    }[cut.title];
    if (add) await expect(add).toBeDisabled();

    await page.unroute(cut.url);
    await broken.getByRole("button", { name: tr.common.actions.retry.label }).click();
    await expect(broken.getByRole("table")).toBeVisible();
    if (add) await expect(add).toBeEnabled();
  });
}

test("the new button waits for the list", async ({ page }) => {
  await openAdmin(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/admin\/users$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(section(page, a.users.title).getByRole("status")).toHaveText(a.users.loading);
  await expect(newUser(page)).toBeDisabled();
  // The palette offers no more than the buttons do.
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("option", { name: a.actions.newDepartment })).toBeVisible();
  await expect(page.getByRole("option", { name: a.actions.newUser })).toHaveCount(0);
  await page.keyboard.press("Escape");
  release();
  await expect(newUser(page)).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("option", { name: a.actions.newUser }).click();
  await expect(areaOf(page, f.newTitle).getByLabel(f.email)).toBeFocused();
});

test("the new user form: field errors, the hidden password and the sorted place", async ({
  page,
}) => {
  await openAdmin(page);
  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/admin/users")) sent += 1;
  });
  await newUser(page).click();
  const area = areaOf(page, f.newTitle);
  const email = area.getByLabel(f.email);
  const pass = area.getByLabel(f.password, { exact: true });
  const operator = area.getByRole("radio", { name: tr.common.roles.OPERATOR });
  const finance = area.getByRole("radio", { name: tr.common.roles.FINANCE });
  await expect(email).toBeFocused();
  await expect(operator).toBeChecked();
  await expect(newUser(page)).toBeDisabled();

  await button(area, f.create).click();
  await expect(email).toHaveAccessibleDescription(a.userErrors.emailRequired);
  await expect(pass).toHaveAccessibleDescription(a.userErrors.passwordRequired);
  await expect(email).toBeFocused();

  await email.fill(E2E_FINANCE.email);
  await pass.fill("elevenchars");
  await button(area, f.create).click();
  await expect(pass).toHaveAccessibleDescription(a.userErrors.passwordShort);
  await expect(pass).toBeFocused();
  expect(sent).toBe(0);

  await pass.fill(password);
  await button(area, f.create).click();
  await expect(email).toHaveAccessibleDescription(a.userErrors.emailTaken);
  await expect(email).toBeFocused();

  // The role is one radio group: the arrows move inside it.
  await operator.focus();
  await page.keyboard.press("ArrowRight");
  await expect(finance).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(operator).toBeChecked();

  await expect(pass).toHaveAttribute("type", "password");
  await button(area, f.show).click();
  await expect(pass).toHaveAttribute("type", "text");
  await button(area, f.hide).click();
  await expect(pass).toHaveAttribute("type", "password");
  await button(area, f.show).click();
  await cancel(area).click();
  await expect(newUser(page)).toBeFocused();
  await newUser(page).click();
  await expect(pass).toHaveAttribute("type", "password");
  await expect(pass).toHaveValue("");
  await page.keyboard.press("Escape");

  // Last in the alphabet, so only its role can put it above the Finance account.
  const added = account("zzz-sorted");
  await addUser(page, added);
  await expect(areaOf(page, added.email)).toBeVisible();
  await expect(adminRow(page, added.email).first().getByRole("button")).toBeFocused();
  // Added last but first in the alphabet: being new does not put it at the end.
  const first = account("aaa-sorted");
  await addUser(page, first);
  await expect(areaOf(page, first.email)).toBeVisible();
  // Operators come before Finance, whatever the address; within a role the address decides.
  const names = await section(page, a.users.title).locator("tbody th").allTextContents();
  const emails = names.map((n) => n.split(" ")[0] ?? "");
  const firstFinance = emails.indexOf(E2E_FINANCE.email);
  expect(firstFinance).toBeGreaterThan(0);
  // All of this file's Operators, not only the new two: without a rule PostgreSQL may put a new row
  // anywhere, so one pair can look sorted by chance.
  const operators = emails
    .slice(0, firstFinance)
    .filter((e) => e === E2E_OPERATOR.email || e.includes(`-${run}@`));
  expect(operators).toEqual(expect.arrayContaining([first.email, E2E_OPERATOR.email, added.email]));
  expect(operators).toEqual([...operators].sort());
});

test("what someone else did meanwhile is said, and the step can only be closed", async ({
  browser,
}) => {
  const mine = await (await browser.newContext()).newPage();
  const theirs = await (await browser.newContext()).newPage();
  const op = account("meanwhile");
  await openAdmin(mine);
  await addUser(mine, op);
  await openAdmin(theirs);

  const confirmIn = async (page: Page, action: string, ok: string) => {
    await page.bringToFront();
    const area = await rowStep(page, op.email, action);
    const field = area.getByLabel(f.newPassword, { exact: true });
    if ((await field.count()) > 0) await field.fill("second-pass-5678");
    return { area, ok: button(area, ok) };
  };
  const finish = async (action: string, ok: string, done: string) => {
    const step = await confirmIn(theirs, action, ok);
    await step.ok.click();
    await expect(step.area.getByRole("status")).toHaveText(done);
  };
  const refused = async (step: Awaited<ReturnType<typeof confirmIn>>, sentence: string) => {
    await mine.bringToFront();
    await step.ok.click();
    await expect(step.area.getByRole("status")).toHaveText(sentence);
    await expect(step.ok).toBeDisabled();
    await expect(cancel(step.area)).toBeFocused();
    await cancel(step.area).click();
  };
  const row = adminRow(mine, op.email).first();

  const reset = await confirmIn(mine, a.actions.resetPassword, s.confirm.reset.ok);
  await finish(a.actions.disable, s.confirm.disable.ok, s.done.disable);
  await refused(reset, s.meanwhile.resetDisabled);
  await expect(row).toContainText(a.users.inactiveName(op.email));

  const enable = await confirmIn(mine, a.actions.enable, s.confirm.enable.ok);
  await finish(a.actions.enable, s.confirm.enable.ok, s.done.enable);
  await refused(enable, s.meanwhile.enableActive);
  await expect(row).not.toContainText(a.users.inactiveName(op.email));

  const disable = await confirmIn(mine, a.actions.disable, s.confirm.disable.ok);
  // Their row is still open on the confirmation's result.
  await finish(a.actions.disable, s.confirm.disable.ok, s.done.disable);
  await refused(disable, s.meanwhile.disableDisabled);
});

test("the other FINANCE account was deactivated meanwhile", async ({ browser }) => {
  const mine = await (await browser.newContext()).newPage();
  const theirs = await (await browser.newContext()).newPage();
  const other = account("other-finance");
  await openAdmin(mine);
  await addUser(mine, other, "FINANCE");
  await openAdmin(theirs);

  await mine.bringToFront();
  const own = await rowStep(mine, E2E_FINANCE.email, a.actions.disable);
  await expect(own).toContainText(s.confirm.disableOwn.question);
  await expect(cancel(own)).toBeFocused();

  await theirs.bringToFront();
  const off = await rowStep(theirs, other.email, a.actions.disable);
  await button(off, s.confirm.disable.ok).click();
  await expect(off.getByRole("status")).toHaveText(s.done.disable);

  await mine.bringToFront();
  await button(own, s.confirm.disableOwn.ok).click();
  await expect(own.getByRole("status")).toHaveText(s.meanwhile.disableLast);
  await cancel(own).click();
  // The button it came from is closed now, so the row takes the focus.
  await expect(button(own, a.actions.disable)).toBeDisabled();
  await expect(
    adminRow(mine, E2E_FINANCE.email).getByRole("button", { name: E2E_FINANCE.email }),
  ).toBeFocused();
});

test("without an answer the only way on is to ask for everything again", async ({ page }) => {
  await openAdmin(page);
  const op = account("silent");
  await addUser(page, op);
  const area = await rowStep(page, op.email, a.actions.resetPassword);
  await area.getByLabel(f.newPassword, { exact: true }).fill("second-pass-5678");
  await page.route(/\/admin\/users\/[^/]+\/password$/, (route) => route.abort());
  await button(area, s.confirm.reset.ok).click();
  await expect(area.getByRole("status")).toHaveText(s.noAnswer.reset);
  const refresh = area.getByRole("button", { name: a.refresh });
  await expect(refresh).toBeFocused();
  await expect(newUser(page)).toBeDisabled();
  await refresh.click();
  await expect(area).toHaveCount(0);
  await expect(newUser(page)).toBeEnabled();
});

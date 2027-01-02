import { E2E_FINANCE } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { isolateAdminFixtures } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { announced, departmentArea, fromBar, login, tr } from "./support/ui";

const { en } = DICTIONARIES;
const a = tr.admin;
const ev = a.events;
const run = Date.now().toString(36);
const LIST = /\/admin\/events\?.*pageSize=25/;

test.beforeAll(isolateAdminFixtures);

async function openAdmin(page: Page) {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
}

const log = (page: Page) => page.getByRole("region", { name: ev.title, exact: true });
const rows = (page: Page) => log(page).locator("tbody tr");
const select = (page: Page, name: string) => log(page).getByRole("combobox", { name, exact: true });
const subjectFilter = (page: Page) => select(page, ev.filterSubject);
const eventFilter = (page: Page) => select(page, ev.filterEvent);
const retry = (page: Page) =>
  log(page).getByRole("button", { name: tr.common.actions.retry.label });

/** A department with both approvers, made through the API with the page's own session. */
async function department(page: Page, name: string) {
  const json = {
    name,
    approverEmail: `lead-${run}@test.local`,
    backupApproverEmail: `second-${run}@test.local`,
  };
  const res = await page.request.post("/admin/departments", { data: json });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  /** An update that changes nothing; the server writes its event all the same (AC37.3). */
  const touch = async () => {
    const put = await page.request.put(`/admin/departments/${id}`, {
      data: { ...json, expected: json },
    });
    expect(put.status()).toBe(200);
  };
  return { json, touch };
}

/**
 * Holds the list's request until released, then lets it through or cuts it. The total's own small
 * query is left alone.
 */
async function gate(page: Page, end: "continue" | "abort" = "continue") {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(LIST, async (route) => {
    await held;
    await route[end]();
  });
  return release;
}

test("AC37.3, AC37.4: who did it, the backup, and an update that changed nothing", async ({
  page,
}) => {
  const name = `Kayit-${run}`;
  await openAdmin(page);
  const { json, touch } = await department(page, name);
  await touch();
  await page.reload();

  const mine = rows(page).filter({ hasText: name });
  await expect(mine).toHaveCount(2);
  await expect(mine.nth(0)).toContainText(ev.names.DEPARTMENT_UPDATED);
  await expect(mine.nth(0)).toContainText(`${ev.unchanged} · ${E2E_FINANCE.email}`);
  await expect(mine.nth(1)).toContainText(
    `${ev.fields.approverEmail}: ${json.approverEmail}; ` +
      `${ev.fields.backupApproverEmail}: ${json.backupApproverEmail} · ${E2E_FINANCE.email}`,
  );
  await expect(log(page).getByRole("columnheader")).toHaveText([
    ev.columns.at,
    ev.columns.event,
    ev.columns.subject,
  ]);
});

test("#101: Target comes first and narrows Event; both selects are named", async ({ page }) => {
  await openAdmin(page);
  await department(page, `Suzgec-${run}`);
  await page.reload();
  const total = log(page).getByText(/kayıtlar silinmez/);
  const said = await total.textContent();

  await expect(log(page).getByRole("combobox").nth(0)).toHaveAccessibleName(ev.filterSubject);
  await expect(log(page).getByRole("combobox").nth(1)).toHaveAccessibleName(ev.filterEvent);

  await eventFilter(page).selectOption({ label: ev.names.DEPARTMENT_CREATED });
  await subjectFilter(page).selectOption({ label: ev.subjects.USER });
  await expect(eventFilter(page)).toHaveValue("");
  await expect(eventFilter(page).getByRole("option")).toHaveText([
    ev.all,
    ev.names.USER_CREATED,
    ev.names.USER_PASSWORD_RESET,
    ev.names.USER_DISABLED,
    ev.names.USER_ENABLED,
  ]);
  await expect(rows(page).filter({ hasText: ev.names.DEPARTMENT_CREATED })).toHaveCount(0);
  // The heading counts the whole log, whatever the filter says.
  await expect(total).toHaveText(said ?? "");

  // An event the new target also has stays chosen.
  await eventFilter(page).selectOption({ label: ev.names.USER_CREATED });
  await subjectFilter(page).selectOption({ label: ev.all });
  await expect(eventFilter(page)).toHaveValue("USER_CREATED");
});

test("#102: the done notice follows the language", async ({ page }) => {
  await openAdmin(page);
  await page.getByRole("button", { name: a.actions.newDepartment }).click();
  const form = departmentArea(page, a.departmentForm.newTitle);
  await form.getByLabel(a.departmentForm.name).fill(`Dil-${run}`);
  await form.getByLabel(a.departmentForm.approverEmail).fill(`lead-${run}@test.local`);
  await form.getByRole("button", { name: a.departmentForm.create, exact: true }).click();
  await announced(page, a.departmentSteps.done.new);

  await fromBar(page, page.getByRole("button", { name: tr.common.lang.en }));
  await announced(page, en.admin.departmentSteps.done.new);
  await expect(page.getByText(a.departmentSteps.done.new)).toHaveCount(0);
  await fromBar(page, page.getByRole("button", { name: tr.common.lang.tr }));
});

test("the log says it is loading or could not be loaded, and can be tried again", async ({
  page,
}) => {
  await openAdmin(page);
  await department(page, `Acilis-${run}`);

  await page.route(LIST, (route) => route.abort());
  await page.reload();
  await expect(log(page).getByRole("alert")).toContainText(ev.failed);
  await expect(log(page).getByRole("table")).toHaveCount(0);
  // The other sections are their own requests.
  await expect(page.getByRole("region", { name: a.departments.title })).toContainText(
    `Acilis-${run}`,
  );

  // A second failure puts the focus on the button that has just come back.
  const failedAgain = page.waitForEvent("requestfailed", (r) => LIST.test(r.url()));
  await retry(page).click();
  await failedAgain;
  await expect(retry(page)).toBeFocused();

  await page.unroute(LIST);
  const release = await gate(page);
  await retry(page).click();
  await expect(log(page).getByRole("status")).toHaveText(ev.loading);
  release();
  await expect(rows(page).first()).toBeVisible();
  await expect(log(page).getByRole("alert")).toHaveCount(0);
  // Nothing was used before the log arrived: its first control takes the focus.
  await expect(subjectFilter(page)).toBeFocused();
});

test("the old rows stay while a filter loads, and when it fails", async ({ page }) => {
  await openAdmin(page);
  await department(page, `Eski-${run}`);
  // A user event too, so the log narrowed to users has rows of its own.
  const user = { email: `old-${run}@test.local`, role: "OPERATOR", password: "first-pass-1234" };
  expect((await page.request.post("/admin/users", { data: user })).status()).toBe(201);
  await page.reload();
  const created = rows(page).filter({ hasText: `Eski-${run}` });
  await expect(created).toHaveCount(1);

  const release = await gate(page);
  await subjectFilter(page).selectOption({ label: ev.subjects.USER });
  await expect(log(page).getByRole("status")).toHaveText(tr.common.loading);
  await expect(log(page).getByRole("table")).toHaveAttribute("aria-busy", "true");
  await expect(created).toHaveCount(1);
  await expect(subjectFilter(page)).toBeDisabled();
  release();
  await expect(created).toHaveCount(0);
  await expect(subjectFilter(page)).toBeFocused();

  await page.route(LIST, (route) => route.abort());
  await subjectFilter(page).selectOption({ label: ev.subjects.DEPARTMENT });
  await expect(log(page).getByRole("alert")).toContainText(ev.filterFailed);
  await expect(subjectFilter(page)).toHaveValue("DEPARTMENT");
  await expect(rows(page).first()).toBeVisible();
  await expect(created).toHaveCount(0);
  await expect(subjectFilter(page)).toBeFocused();
  await page.unroute(LIST);
  await retry(page).click();
  await expect(created).toHaveCount(1);
  await expect(subjectFilter(page)).toBeFocused();
});

test("offline, the log says the filter could not be loaded", async ({ page, context }) => {
  await openAdmin(page);
  await department(page, `Agsiz-${run}`);
  await page.reload();
  await expect(rows(page).first()).toBeVisible();

  await context.setOffline(true);
  await subjectFilter(page).selectOption({ label: ev.subjects.USER });
  await expect(log(page).getByRole("alert")).toContainText(ev.filterFailed);
  await expect(subjectFilter(page)).toBeFocused();

  await context.setOffline(false);
  await retry(page).click();
  await expect(log(page).getByRole("alert")).toHaveCount(0);
  await expect(rows(page).filter({ hasText: `Agsiz-${run}` })).toHaveCount(0);
});

test("the old rows stay while a page loads, and when it fails", async ({ page }) => {
  await openAdmin(page);
  // Three pages; the first two open with a row of their own, so the old page cannot pass for the new.
  const { touch } = await department(page, `Sayfa-${run}`);
  const touches = async (count: number) => {
    for (let i = 0; i < count; i++) await touch();
  };
  await touches(25);
  await department(page, `Sayfa2-${run}`);
  await touches(24);
  await department(page, `Sayfa1-${run}`);
  await page.reload();
  const pager = log(page).getByTestId("event-pager");
  const next = pager.getByRole("button", { name: ev.next });
  const prev = pager.getByRole("button", { name: ev.prev });
  const firstRow = rows(page).first();
  const onPage1 = async () => {
    await expect(pager).toContainText(/olayın 1–25 arası/);
    await expect(pager).toContainText(/1 \/ \d+/);
    await expect(firstRow).toContainText(`Sayfa1-${run}`);
  };
  const onPage2 = async () => {
    await expect(pager).toContainText(/olayın 26–50 arası/);
    await expect(pager).toContainText(/2 \/ \d+/);
    await expect(firstRow).toContainText(`Sayfa2-${run}`);
  };
  /** The wait is told beside the page buttons and nowhere else in the log. */
  const waiting = async () => {
    await expect(pager.getByRole("status")).toHaveText(tr.common.loading);
    await expect(log(page).getByRole("status")).toHaveCount(1);
    await expect(log(page).getByRole("table")).toHaveAttribute("aria-busy", "true");
    await expect(prev).toBeDisabled();
    await expect(next).toBeDisabled();
  };
  await onPage1();

  const arrive = await gate(page);
  await next.click();
  await waiting();
  await onPage1();
  arrive();
  await onPage2();
  await expect(log(page).getByRole("status")).toHaveCount(0);
  await expect(log(page).getByRole("table")).toHaveAttribute("aria-busy", "false");
  await expect(next).toBeFocused();

  // From the middle both buttons are open, so the wait is what closes them.
  await expect(prev).toBeEnabled();
  await expect(next).toBeEnabled();
  const cut = await gate(page, "abort");
  await next.click();
  await waiting();
  await onPage2();
  cut();
  await expect(pager.getByRole("alert")).toContainText(ev.pageFailed(3));
  await onPage2();
  await expect(next).toBeFocused();
  await page.unroute(LIST);
  await retry(page).click();
  await expect(pager).toContainText(/olayın 51–\d+ arası/);
  await expect(pager).toContainText(/3 \/ \d+/);
  // On the last page "next" stays disabled, and its neighbour takes the focus.
  await expect((await next.isEnabled()) ? next : prev).toBeFocused();
});

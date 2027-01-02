import { E2E_FINANCE } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { LANGS, type Lang } from "../src/client/i18n/lang";
import { isolateAdminFixtures, openDepartment } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import { accountMenu, login } from "./support/ui";

const run = Date.now().toString(36);
/** The longest a name (100) and an address (254) may be, with no place of their own to break. */
const longName = `Uzun-${run}-`.padEnd(100, "n");
const longEmail = (letter: string) =>
  `${`${run}-`.padEnd(64, letter)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.com`;
const approver = longEmail("a");
const backup = longEmail("y");
const userEmail = longEmail("u");
/** A name narrower than a finger. */
const shortName = "IK";

test.beforeAll(async ({ browser }) => {
  await isolateAdminFixtures();
  await openDepartment(shortName, "ik@test.local");
  const page = await browser.newPage();
  await login(page, E2E_FINANCE);
  const json = { name: longName, approverEmail: approver, backupApproverEmail: backup };
  const res = await page.request.post("/admin/departments", { data: json });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  // More than one page of events, so that the page buttons are there to measure.
  for (let i = 0; i < 26; i++) {
    const put = await page.request.put(`/admin/departments/${id}`, {
      data: { ...json, expected: json },
    });
    expect(put.status()).toBe(200);
  }
  const user = { email: userEmail, role: "OPERATOR", password: "first-pass-1234" };
  expect((await page.request.post("/admin/users", { data: user })).status()).toBe(201);
  await page.close();
});
test.afterAll(isolateAdminFixtures);

/**
 * Everything pressed inside `scope`: its box, and whether it is a button, a field or another. A radio
 * is pressed through its label.
 */
const measure = (scope: Locator) =>
  scope.evaluate((root) => {
    const all = [
      ...root.querySelectorAll<HTMLElement>(
        "button, a[href]:not(.sv-skip), select, input:not([type=radio]), .sv-adm-roles label",
      ),
    ].filter((el) => el.getClientRects().length > 0);
    const boxes = all.map((el) => {
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? "") || el.tagName;
      const sized = el.matches(".sv-btn, select, input, .sv-adm-roles label");
      return {
        name: name.slice(0, 40),
        sized,
        width: r.width,
        height: r.height,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
      };
    });
    const over: string[] = [];
    boxes.forEach((a, i) => {
      boxes.slice(i + 1).forEach((b) => {
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 0.5 && y > 0.5) over.push(`${a.name} / ${b.name}`);
      });
    });
    return { boxes, over };
  });

async function check(page: Page, state: string, width: number, scope: Locator) {
  const { boxes, over } = await measure(scope);
  expect(boxes.length, `${state}: something to measure`).toBeGreaterThan(0);
  expect(over, `${state}: overlapping`).toEqual([]);
  for (const box of boxes) {
    const what = `${state}: ${box.name}`;
    if (width >= 768 && width < 1200) {
      expect(box.height, `${what} height`).toBeGreaterThanOrEqual(39.9);
      expect(box.width, `${what} width`).toBeGreaterThanOrEqual(39.9);
    }
    // DESIGN §6.3: buttons and the fields beside them, 40 px on a tablet, 34 px on a desktop.
    if (box.sized && (width === 768 || width === 1440))
      expect(box.height, `${what} size`).toBeCloseTo(width === 768 ? 40 : 34, 0);
  }
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, `${state}: sideways scroll`).toBeLessThanOrEqual(0);
  const text = (await page.locator("body").textContent()) ?? "";
  expect(text, `${state}: raw key`).not.toMatch(
    /\b(admin|common|keys|labels|desk|budget)\.[a-z][A-Za-z]*\b/,
  );
}

async function walk(page: Page, lang: Lang, width: number) {
  const t = DICTIONARIES[lang];
  const a = t.admin;
  const whole = page.locator("body");
  const rowButton = (name: string) =>
    page.locator(".sv-adm").getByRole("button", { name, exact: true });
  const area = (name: string) => page.getByRole("group", { name, exact: true });
  const press = (scope: Locator, name: string) =>
    scope.getByRole("button", { name, exact: true }).click();
  const cancel = (name: string) => press(area(name), t.common.actions.cancel.label);
  const at = (state: string, scope = whole) =>
    check(page, `${lang} ${width} ${state}`, width, scope);

  await expect(rowButton(longName)).toBeVisible();
  await expect(rowButton(userEmail)).toBeVisible();
  await expect(page.getByTestId("event-pager")).toBeVisible();
  await expect(page.locator(".sv-events select")).toHaveCount(2);
  await at("closed lists");
  await expect(rowButton(shortName)).toBeVisible();

  await rowButton(longName).click();
  await expect(area(longName)).toBeVisible();
  await at("open department");
  await press(area(longName), a.actions.archive);
  await at("archive question");
  await cancel(longName);

  await press(area(longName), a.actions.edit);
  await area(longName).getByLabel(a.departmentForm.approverEmail).fill("yeni@test.local");
  await at("department form");
  await page.getByRole("link", { name: t.common.screens.budget, exact: true }).click();
  const asked = page.getByRole("alertdialog");
  await expect(asked).toBeVisible();
  await at("leave window", asked);
  await press(asked, t.common.leave.stay);
  await cancel(longName);

  await press(whole, a.actions.newDepartment);
  await at("new department");
  await cancel(a.departmentForm.newTitle);

  await rowButton(a.users.you(E2E_FINANCE.email)).click();
  await expect(area(E2E_FINANCE.email)).toContainText(a.users.lastFinance);
  await at("last finance account");

  await rowButton(userEmail).click();
  await at("open user");
  await press(area(userEmail), a.actions.resetPassword);
  await at("password form");
  await cancel(userEmail);
  await press(area(userEmail), a.actions.disable);
  await at("disable question");
  await cancel(userEmail);

  await press(whole, a.actions.newUser);
  await at("new user");
  await cancel(a.userForm.newTitle);

  await accountMenu(page).click();
  await expect(page.getByRole("group", { name: t.common.account.label })).toBeVisible();
  await at("account menu", page.getByRole("banner"));
}

/** The boards' own measures (stil/savak-yonetim.css); 34 px between sections is written 32 (§5). */
for (const { width, users, at, fields } of [
  { width: 768, users: 0.56, at: 142, fields: 2 },
  { width: 1440, users: 0.6, at: 170, fields: 3 },
]) {
  test(`the boards' columns, filters and gaps at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, E2E_FINANCE);
    const t = DICTIONARIES.tr;
    await page.getByRole("link", { name: t.common.screens.admin }).click();
    await expect(page.getByTestId("event-pager")).toBeVisible();
    const box = async (selector: string) => {
      const found = await page.locator(selector).first().boundingBox();
      if (!found) throw new Error(`nothing at ${selector}`);
      return found;
    };
    const table = await box(".sv-adm-table--departments");
    const share = async (name: string) =>
      (await box(`.sv-adm-table--${name} th:first-child`)).width / table.width;
    expect(await share("departments")).toBeCloseTo(0.36, 2);
    expect(await share("users")).toBeCloseTo(users, 2);
    // A head cell and a row's first cell, in a list and in the log.
    for (const cell of [
      ".sv-adm thead th:first-child",
      ".sv-adm tbody th:first-child",
      ".sv-events thead th:first-child",
      ".sv-events tbody td:first-child",
    ])
      await expect(page.locator(cell).first(), cell).toHaveCSS("padding-left", "16px");

    // One section ends and the next one's heading follows: no more than the boards' gap.
    const next = await box(".sv-adm + .sv-adm .sv-adm-head");
    expect(next.y - (table.y + table.height), "gap to Kullanıcılar").toBeCloseTo(32, 0);
    const above = await box(".sv-adm-table--users");
    const log = await box(".sv-events-head");
    expect(log.y - (above.y + above.height), "gap to Olay kaydı").toBeCloseTo(32, 0);

    expect((await box(".sv-events th:first-child")).width).toBeCloseTo(at, 0);
    const select = (label: string) => page.getByRole("combobox", { name: label });
    await expect(select(t.admin.events.filterSubject)).toHaveCSS("width", "140px");
    await expect(select(t.admin.events.filterEvent)).toHaveCSS("width", "220px");

    await page.getByRole("button", { name: t.admin.actions.newDepartment }).click();
    const tops = await page
      .locator(".sv-adm-fields > *")
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
    expect(new Set(tops.slice(-fields).map((r) => r.top)).size, "fields on one line").toBe(1);
    const form = await box(".sv-adm-fields");
    expect(form.width).toBeLessThanOrEqual(1040);
  });
}

// 375: the phone layout is Slice 41's; until then the same page wraps and never scrolls sideways.
for (const lang of LANGS) {
  for (const width of [375, 768, 1024, 1440]) {
    test(`AC37.9: Yönetim at ${width} px in ${lang}: sizes, no overlap, no sideways scroll`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await login(page, E2E_FINANCE);
      await page.getByRole("link", { name: DICTIONARIES.tr.common.screens.admin }).click();
      if (lang !== "tr") {
        await accountMenu(page).click();
        await page.getByRole("button", { name: DICTIONARIES[lang].common.lang[lang] }).click();
      }
      await walk(page, lang, width);
    });
  }
}

/** Slice 29: the Desk's strip and its four states: empty, loading, not loaded, connection lost. */
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { openEnvelope, resetDocuments, setInvoiceDate } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  accountButton,
  asked,
  backToDesk,
  deskRow,
  list,
  login,
  openedDocumentId,
  sheet,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

const en = DICTIONARIES.en;
const states = tr.desk.states;
const uploadButton = (page: Page, d = tr) =>
  page.getByRole("button", { name: d.common.actions.openUpload.label });
const section = (page: Page, name: string) => list(page).getByRole("region", { name, exact: true });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.tagName);
const periodButton = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: tr.desk.periods.label });

test.use({ timezoneId: "America/New_York" });
test.beforeEach(resetDocuments);

test("an empty Desk says so in each section, in TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  for (const d of [tr, en]) {
    if (d === en) await switchLanguage(page, "en");
    const s = d.desk.states;
    const [mine, others, closed] = [
      d.desk.board.sections.mine,
      d.desk.board.sections.others,
      d.desk.board.sections.closed,
    ];
    const region = (name: string) =>
      page
        .getByRole("region", { name: d.desk.listLabel })
        .getByRole("region", { name, exact: true });
    await expect(region(mine)).toContainText(`${s.emptyMine[0]} ${s.emptyMine[1]}`);
    await expect(region(mine)).toContainText(d.desk.board.documents(0));
    await expect(region(mine)).not.toContainText(d.desk.board.toSubmit(0));
    await expect(region(others)).toContainText(s.emptyOthers);
    await expect(region(closed)).toContainText(s.emptyClosed.today);
    await expect(uploadButton(page, d)).toBeEnabled();
  }
});

test("while the list loads it says so, without counts and without upload, in TR and EN", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/desk", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(section(page, tr.desk.board.sections.mine)).toContainText(states.loading);
  await expect(section(page, tr.desk.board.sections.others)).toContainText(states.loadingShort);
  await expect(section(page, tr.desk.board.sections.closed)).toContainText(states.loadingShort);
  await expect(list(page)).not.toContainText(tr.desk.board.documents(0));
  await expect(uploadButton(page)).toBeDisabled();
  await page.keyboard.press("u");
  await expect(page.getByRole("form", { name: tr.documents.upload.title })).toHaveCount(0);

  await switchLanguage(page, "en");
  const enList = page.getByRole("region", { name: en.desk.listLabel });
  await expect(enList).toContainText(en.desk.states.loading);
  await expect(enList).toContainText(en.desk.states.loadingShort);

  release();
  await expect(enList).toContainText(en.desk.states.emptyOthers);
  await expect(uploadButton(page, en)).toBeEnabled();
});

test("a list that never came says so and offers to try again, in TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await page.route("**/desk", (route) => route.abort());
  await page.reload();
  const mine = section(page, tr.desk.board.sections.mine);
  await expect(mine.getByRole("alert")).toHaveText(states.failed);
  await expect(section(page, tr.desk.board.sections.others)).toContainText(states.failedShort);
  await expect(section(page, tr.desk.board.sections.closed)).toContainText(states.failedShort);
  await expect(list(page)).not.toContainText(states.lost);

  await switchLanguage(page, "en");
  const enList = page.getByRole("region", { name: en.desk.listLabel });
  await expect(enList.getByRole("alert")).toHaveText(en.desk.states.failed);
  await expect(enList).toContainText(en.desk.states.failedShort);

  // Still cut: the button is there again and keeps the focus.
  const retry = page.getByRole("button", { name: en.desk.states.retry });
  await retry.click();
  await expect(retry).toBeFocused();

  await page.unroute("**/desk");
  await retry.click();
  await expect(enList).toContainText(en.desk.states.emptyOthers);
  await expect(uploadButton(page, en)).toBeFocused();
});

test("without a connection the list stays, says since when and stops what would be sent", async ({
  page,
  context,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  const istanbulDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(),
  );
  await page.clock.install({ time: new Date(`${istanbulDay}T16:38:00+03:00`) });
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);
  await expect(deskRow(page, id)).toBeFocused();
  await page.clock.fastForward("03:00");

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  const lost = page.getByRole("alert");
  await expect(lost).toHaveText(`${states.lost} ${states.shownAt("16:38", "'de")}`);
  await expect(page.getByRole("button", { name: states.retry })).toBeVisible();
  await expect(list(page).getByRole("button", { name: /Listeyi yenile/ })).toHaveCount(0);
  await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
  await expect(uploadButton(page)).toBeDisabled();

  // The row's buttons are shut and say why.
  for (const kind of ["submit", "discard"] as const) {
    await expect(list(page).getByRole("button", { name: tr.desk.ask[kind].open })).toBeDisabled();
  }
  await expect(list(page)).toContainText(states.noSubmit);

  // Neither the keys nor the palette start what cannot be sent.
  await deskRow(page, id).focus();
  for (const key of ["s", "Backspace"]) {
    await page.keyboard.press(key);
    await expect(asked(page, key === "s" ? "submit" : "discard")).toHaveCount(0);
  }
  await page.keyboard.press("u");
  await expect(page.getByRole("form", { name: tr.documents.upload.title })).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: tr.keys.palette.title });
  await expect(palette.getByRole("option", { name: tr.keys.help.title })).toBeVisible();
  for (const action of ["submit", "discard", "openUpload"] as const) {
    await expect(
      palette.getByRole("option", { name: tr.common.actions[action].label }),
    ).toHaveCount(0);
  }
  await page.keyboard.press("Escape");

  await switchLanguage(page, "en");
  await expect(lost).toHaveText("Connection lost. Showing the state at 16:38.");
  await switchLanguage(page, "tr");

  // A day later the sentence names the day too.
  await page.clock.fastForward("24:00:00");
  const [year, month, day] = istanbulDay.split("-");
  const yearPart = istanbulDay.endsWith("12-31") ? `.${year}` : "";
  await expect(lost).toHaveText(
    `${states.lost} ${states.shownAt(`${day}.${month}${yearPart} 16:38`, "'de")}`,
  );

  // The connection comes back: the list refreshes by itself and the warning leaves.
  await context.setOffline(false);
  await expect(lost).toHaveCount(0);
  await expect(uploadButton(page)).toBeEnabled();
});

test("without a connection the full screen warns too and its buttons are shut", async ({
  page,
  context,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const submit = sheet(page).getByRole("button", { name: tr.common.actions.submit.label });
  const discard = sheet(page).getByRole("button", { name: tr.common.actions.discard.label });
  await expect(submit).toBeEnabled();

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("alert").filter({ hasText: states.lost })).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(discard).toBeDisabled();
  await expect(sheet(page)).toContainText(states.noSubmit);
  await expect(sheet(page).getByTestId("sheet-status")).toBeVisible();
  await page.keyboard.press("s");
  await expect(asked(page, "submit")).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();

  // The warning leaves under the focus: it goes to "← Masa", not to the page's body.
  await page.getByRole("button", { name: states.retry }).focus();
  await context.setOffline(false);
  await expect(submit).toBeEnabled();
  await expect(sheet(page)).not.toContainText(states.noSubmit);
  await expect(page.locator("#full-back")).toBeFocused();
});

test("a refresh that fails by itself is the same state; trying again ends it", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await backToDesk(page);
  await page.route("**/desk", (route) => route.abort());
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("alert")).toContainText(states.lost);
  await expect(list(page).locator("button[data-row]")).toHaveCount(1);

  await page.unroute("**/desk");
  await page.getByRole("button", { name: states.retry }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe("BUTTON");
});

test("the strip picks the period by mouse; Shift+D follows the menu's order", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const november = openedDocumentId(page);
  await upload(page, "fatura-onay.pdf");
  const october = openedDocumentId(page);
  await setInvoiceDate(october, "2026-10-15");
  await page.goto("/");

  const button = periodButton(page);
  await expect(button).toContainText(tr.desk.periods.all);
  await button.click();
  const menu = page.getByRole("group", { name: tr.desk.periods.label });
  await expect(menu.getByRole("button")).toHaveText([
    tr.desk.periods.all,
    "Kasım 2026",
    "Ekim 2026",
  ]);
  await expect(menu.getByRole("button", { pressed: true })).toHaveText(tr.desk.periods.all);
  await menu.getByRole("button", { name: "Ekim 2026" }).click();
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toContainText("Ekim 2026");
  await expect(deskRow(page, october)).toBeVisible();
  await expect(deskRow(page, november)).toHaveCount(0);

  // Esc and a click outside close the menu and change nothing.
  await button.click();
  await expect(menu.getByRole("button", { pressed: true })).toHaveText("Ekim 2026");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await list(page).getByRole("heading", { level: 2 }).first().click();
  await expect(menu).toHaveCount(0);

  await page.locator("#main").focus();
  // From the chosen October, the menu's order: all periods, November, October.
  for (const expected of [tr.desk.periods.all, "Kasım 2026", "Ekim 2026"]) {
    await page.keyboard.press("Shift+D");
    await expect(button).toContainText(expected);
  }
});

test("the account menu holds who, the role, the language and the way out", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);

  const account = accountButton(page);
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await account.click();
  const menu = page.getByRole("group", { name: tr.desk.strip.account });
  await expect(menu).toContainText(E2E_OPERATOR.email);
  await expect(menu).toContainText(tr.desk.strip.role(tr.common.roles.OPERATOR));
  await expect(menu.getByRole("button")).toHaveText([
    "Türkçe",
    "English",
    tr.common.actions.logout.label,
  ]);
  await expect(menu.getByRole("button", { pressed: true })).toHaveText("Türkçe");
  await menu.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("group", { name: en.desk.strip.account })).toContainText(
    en.desk.strip.role(en.common.roles.OPERATOR),
  );

  // Esc closes the menu only; the open row stays open.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: en.desk.strip.account })).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
  await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");

  const find = page.getByRole("button", { name: new RegExp(`^${en.desk.strip.find}`) });
  await find.click();
  await expect(page.getByRole("dialog", { name: en.keys.palette.title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(find).toBeFocused();

  // Tabbing past the last row closes the menu.
  await accountButton(page).click();
  const out = page.getByRole("button", { name: en.common.actions.logout.label });
  await out.focus();
  await page.keyboard.press("Tab");
  await expect(out).toHaveCount(0);

  await accountButton(page).click();
  await page.getByRole("button", { name: en.common.actions.logout.label }).click();
  await expect(page.getByRole("button", { name: en.common.actions.login.label })).toBeVisible();
});

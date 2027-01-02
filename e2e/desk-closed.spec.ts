/** Slice 29: the Kapandı picker, closed months and the line for undated work (AC29.2, AC29.3). */
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { DeskRow } from "../src/contracts/desk";
import {
  closeEnvelope,
  insertFilelessDocument,
  openDepartment,
  openEnvelope,
  resetDocuments,
  setInvoiceDate,
} from "./support/db";
import { expect, type Page, test } from "./support/test";
import { deskRow, groupHead, list, login, switchLanguage, tr } from "./support/ui";

const en = DICTIONARIES.en;
const b = tr.desk.board;
const s = tr.desk.states;

/** Thursday 17 December 2026, 16:41 in Istanbul; that week began on Monday the 14th. */
const NOW = new Date("2026-12-17T13:41:00.000Z");
const TODAY = "2026-12-17T08:00:00.000Z";
const THIS_WEEK = "2026-12-15T08:00:00.000Z";
const THIS_MONTH = "2026-12-02T08:00:00.000Z";

test.beforeEach(resetDocuments);

/** The Desk answers with these documents discarded at these instants. */
async function closeAt(page: Page, when: Record<string, string>) {
  await page.route("**/desk", async (route) => {
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({
      json: rows.map((r) => {
        const closedAt = when[r.id];
        if (!closedAt) return r;
        const closing = { closedAt, decidedAt: null, decidedByRole: null, reversalReason: null };
        return { ...r, status: "DISCARDED", closing };
      }),
    });
  });
}

/** One open document and one closed today, earlier this week and earlier this month. */
async function threeClosed(page: Page) {
  const ids = {
    open: await insertFilelessDocument("acik.pdf"),
    today: await insertFilelessDocument("bugun.pdf"),
    week: await insertFilelessDocument("hafta.pdf"),
    month: await insertFilelessDocument("ay.pdf"),
  };
  await page.clock.setFixedTime(NOW);
  await closeAt(page, { [ids.today]: TODAY, [ids.week]: THIS_WEEK, [ids.month]: THIS_MONTH });
  await login(page, E2E_OPERATOR);
  return ids;
}

const closedSection = (page: Page, d = tr) =>
  page
    .getByRole("region", { name: d.desk.listLabel })
    .getByRole("region", { name: d.desk.board.sections.closed, exact: true });
const picker = (page: Page, d = tr) => page.getByRole("group", { name: d.desk.board.range.label });
const pick = (page: Page, range: "today" | "week" | "month", d = tr) =>
  picker(page, d).getByRole("button", { name: d.desk.board.range[range], exact: true });
const pressed = (page: Page) => picker(page).getByRole("button", { pressed: true });
const closedRows = (page: Page) => closedSection(page).locator("button[data-row]");
const head = (page: Page) => groupHead(page, b.groups.discarded);

test("AC29.2: Bugün by default, filtered by the closing day, and remembered", async ({ page }) => {
  const ids = await threeClosed(page);

  await expect(pressed(page)).toHaveText(b.range.today);
  // Under Bugün the closed groups come open.
  await expect(head(page)).toHaveAttribute("aria-expanded", "true");
  await expect(closedRows(page)).toHaveCount(1);
  await expect(deskRow(page, ids.today)).toBeVisible();
  await expect(closedSection(page)).toContainText(b.documents(1));

  await pick(page, "week").click();
  await expect(pick(page, "week")).toBeFocused();
  await expect(head(page)).toHaveAttribute("aria-expanded", "false");
  await expect(closedSection(page)).toContainText(b.documents(2));
  await head(page).click();
  await expect(closedRows(page)).toHaveCount(2);
  await expect(deskRow(page, ids.month)).toHaveCount(0);

  await pick(page, "month").click();
  await head(page).click();
  await expect(closedRows(page)).toHaveCount(3);

  await page.reload();
  await expect(pressed(page)).toHaveText(b.range.month);
  await expect(closedSection(page)).toContainText(b.documents(3));
  await expect(deskRow(page, ids.open)).toBeVisible();
});

test("each range says in its own words that nothing was closed, in TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  for (const d of [tr, en]) {
    if (d === en) await switchLanguage(page, "en");
    for (const range of ["today", "week", "month"] as const) {
      await pick(page, range, d).click();
      await expect(closedSection(page, d)).toContainText(d.desk.states.emptyClosed[range]);
    }
  }
});

test("a document outside the range widens it until the operator chooses again", async ({
  page,
}) => {
  const ids = await threeClosed(page);

  await page.goto(`/?doc=${ids.week}`);
  await expect(pressed(page)).toHaveText(b.range.week);
  await expect(deskRow(page, ids.week)).toHaveAttribute("aria-expanded", "true");
  await page.goto(`/?doc=${ids.month}`);
  await expect(pressed(page)).toHaveText(b.range.month);
  await expect(deskRow(page, ids.month)).toHaveAttribute("aria-expanded", "true");

  // Closing the row keeps the widened range; the remembered choice is still Bugün.
  await deskRow(page, ids.month).click();
  await expect(deskRow(page, ids.month)).toHaveAttribute("aria-expanded", "false");
  await expect(pressed(page)).toHaveText(b.range.month);
  await page.goto("/");
  await expect(pressed(page)).toHaveText(b.range.today);

  // A range that already shows the document stays.
  await pick(page, "month").click();
  await page.goto(`/?doc=${ids.week}`);
  await expect(pressed(page)).toHaveText(b.range.month);

  // Choosing a range closes an open closed row, whether the range holds it or not.
  await pick(page, "week").click();
  // Under Bu hafta a closed group comes shut.
  await expect(head(page)).toHaveAttribute("aria-expanded", "false");
  expect(new URL(page.url()).searchParams.get("doc")).toBeNull();
  await head(page).click();
  await expect(deskRow(page, ids.week)).toHaveAttribute("aria-expanded", "false");
  await deskRow(page, ids.week).click();
  await pick(page, "today").click();
  await expect(pressed(page)).toHaveText(b.range.today);
  await expect(pick(page, "today")).toBeFocused();
  await expect(deskRow(page, ids.week)).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("doc")).toBeNull();
});

test("the palette's document widens the range too", async ({ page }) => {
  const ids = await threeClosed(page);
  await expect(deskRow(page, ids.today)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: tr.keys.palette.title });
  await palette.getByRole("combobox").fill("ay.pdf");
  await palette.getByRole("option", { name: /ay\.pdf/ }).click();
  await expect(pressed(page)).toHaveText(b.range.month);
  await expect(deskRow(page, ids.month)).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, ids.month)).toBeFocused();
});

/** Two open documents with no date, one dated October. */
async function undated() {
  const october = await insertFilelessDocument("ekim.pdf");
  await setInvoiceDate(october, "2026-10-15");
  const first = await insertFilelessDocument("tarihsiz-1.pdf");
  await insertFilelessDocument("tarihsiz-2.pdf");
  return { october, first };
}

test("AC29.3: a chosen month says how much open work it cannot show", async ({ page }) => {
  const ids = await undated();
  await login(page, E2E_OPERATOR);
  const line = (n: number) => list(page).getByText(tr.desk.periods.hidden(n));
  await expect(deskRow(page, ids.first)).toBeVisible();
  await expect(line(2)).toHaveCount(0);

  await page.goto("/?p=2026-10");
  await expect(line(2)).toBeVisible();
  await expect(deskRow(page, ids.first)).toHaveCount(0);
  await switchLanguage(page, "en");
  await expect(page.getByText(en.desk.periods.hidden(2))).toBeVisible();
  await switchLanguage(page, "tr");

  await list(page).getByRole("button", { name: tr.desk.periods.all }).click();
  await expect(line(2)).toHaveCount(0);
  await expect(deskRow(page, ids.first)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(groupHead(page, b.groups.uncorrectable)).toBeFocused();
});

test("AC29.3: when the month holds nothing, the line stands without the empty sentence", async ({
  page,
}) => {
  await insertFilelessDocument("tarihsiz.pdf");
  await login(page, E2E_OPERATOR);
  await page.goto("/?p=2026-10");
  await expect(list(page).getByText(tr.desk.periods.hidden(1))).toBeVisible();
  await expect(list(page)).not.toContainText(s.emptyMine.join(" "));
});

test("a document outside the chosen month lifts it while its row is open", async ({ page }) => {
  const ids = await undated();
  await login(page, E2E_OPERATOR);
  const period = page.getByRole("banner").getByRole("button", { name: tr.desk.periods.label });

  await page.goto(`/?p=2026-10&doc=${ids.first}`);
  await expect(deskRow(page, ids.first)).toHaveAttribute("aria-expanded", "true");
  await expect(period).toContainText(tr.desk.periods.all);
  expect(new URL(page.url()).searchParams.get("p")).toBe("2026-10");

  await page.keyboard.press("Escape");
  await expect(period).toContainText("Ekim 2026");
  await expect(deskRow(page, ids.first)).toHaveCount(0);
  // Its row left with the filter: the focus stays in the list.
  await expect(groupHead(page, b.groups.uncorrectable)).toBeFocused();
});

test("N keeps to the chosen month even while another month's row is open", async ({ page }) => {
  const october = await insertFilelessDocument("ekim.pdf");
  await setInvoiceDate(october, "2026-10-15");
  const other = await insertFilelessDocument("kasim-1.pdf");
  await setInvoiceDate(other, "2026-11-15");
  const open = await insertFilelessDocument("kasim-2.pdf");
  await setInvoiceDate(open, "2026-11-16");
  await login(page, E2E_OPERATOR);

  // Newest upload first: with every month, `other` would be the next one.
  await page.goto(`/?p=2026-10&doc=${open}`);
  await expect(deskRow(page, open)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("n");
  await expect(deskRow(page, october)).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, october)).toBeFocused();
  await expect(deskRow(page, other)).toHaveCount(0);
});

test("AC29.11: the period menu marks a closed and a partly closed month", async ({ page }) => {
  await openDepartment("Kapanacak", "kapanacak@test.local");
  for (const [department, period] of [
    ["Operations", "2026-10"],
    ["Operations", "2026-11"],
    ["Kapanacak", "2026-11"],
    ["Operations", "2026-12"],
  ] as const) {
    await openEnvelope(department, period, 1_000_000);
  }
  // October: the only budget is closed (a department without one does not count).
  await closeEnvelope("Operations", "2026-10");
  await closeEnvelope("Operations", "2026-11");
  for (const month of ["10", "11", "12"]) {
    await setInvoiceDate(await insertFilelessDocument(`${month}.pdf`), `2026-${month}-15`);
  }
  await login(page, E2E_OPERATOR);

  for (const d of [tr, en]) {
    if (d === en) await switchLanguage(page, "en");
    const p = d.desk.periods;
    const months = d === en ? ["December", "November", "October"] : ["Aralık", "Kasım", "Ekim"];
    await page.getByRole("banner").getByRole("button", { name: p.label }).click();
    const menu = page.getByRole("group", { name: p.label });
    await expect(menu.getByRole("button")).toHaveText([
      p.all,
      `${months[0]} 2026`,
      `${months[1]} 2026 ${p.closure.partly}`,
      `${months[2]} 2026 ${p.closure.closed}`,
    ]);
    await page.keyboard.press("Escape");
  }
});

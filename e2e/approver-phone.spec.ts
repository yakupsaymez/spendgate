// Slice 28 (AC28.5, AC28.6, AC28.9): the approver's page up to 767 px. The words are spelled out
// here on purpose, not read from the dictionary. Safari is tried in the iOS Simulator before the merge
// and on a real iPhone after it (ADR-0030 §9).
import type { ApprovalView } from "../src/client/api";
import {
  button,
  confirm,
  controls,
  DECISION_REQUEST,
  expectTouchable,
  FILE_REQUEST,
  fontsReady,
  GAD,
  heading,
  KIT,
  LINK,
  NOW,
  openStub,
  PKT,
  PNG,
  pane,
  picture,
  places,
  recorded,
  refused,
  region,
  SRB,
  showLink,
  sideways,
  TGS,
  VIEW_REQUEST,
  windowOf,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const WIDTHS = [320, 375, 430, 767];
/** The decision with its sentence, at the foot of the screen. */
const bar = (page: Page) => page.locator(".sv-ap-decision");
const pdfLink = (page: Page) => region(page).getByRole("link", { name: "Faturayı göster" });
const scrolled = (page: Page) => page.evaluate(() => scrollY);
const toTheEnd = (page: Page) => page.evaluate(() => scrollTo(0, document.body.scrollHeight));

const longest: ApprovalView = {
  ...KIT,
  departmentName: "Uluslararası Pazarlama ve İş Geliştirme Direktörlüğü",
  departmentArchived: true,
  withheldVatMinor: 99_999_999_99,
  payableMinor: 99_999_999_99,
  netMinor: 99_999_999_99,
  vatMinor: 99_999_999_99,
  grossMinor: 99_999_999_99,
  corrections: TGS.corrections,
};

for (const width of WIDTHS)
  test(`AC28.9: at ${width} px nothing scrolls sideways and everything touched has 44 px, TR and EN`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    await page.route(FILE_REQUEST, picture);
    await page.route(DECISION_REQUEST, recorded("REJECTED"));
    const check = async (state: string, least: number) => {
      expect(await sideways(page), state).toBe(0);
      await expectTouchable(page, 44, least);
    };
    for (const [name, view] of Object.entries({ KIT, TGS, PKT, SRB, GAD, PNG, longest })) {
      await openStub(page, view);
      for (const [language, show, close, reject, cancel] of [
        ["English", "Show invoice", "Close", "Reject", "Cancel"],
        ["Türkçe", "Faturayı göster", "Kapat", "Reddet", "Vazgeç"],
      ] as const) {
        const press = (label: string) =>
          page.getByRole("button", { name: label, exact: true }).click();
        await press(language);
        await check(`${name}, ${language}`, 4);
        await press(reject);
        await check(`${name}, ${language}, asked`, 2);
        await press(cancel);
        if (view.file && view.file.mime !== "application/pdf") {
          await press(show);
          // A picture's tools come with it.
          await expect(pane(page).locator(".sv-ap-zoom, .sv-ap-fields")).toBeVisible();
          await check(`${name}, ${language}, invoice`, 2);
          await press(close);
        }
      }
      await button(page, "Reddet").click();
      await button(page, "Reddet").click();
      await expect(heading(page, "Karar kaydedildi")).toBeVisible();
      await check(`${name}, receipt`, 2);
    }
    await page.unroute(VIEW_REQUEST);
    await page.route(VIEW_REQUEST, refused(410, "TOKEN_GONE"));
    await page.goto(LINK);
    await expect(heading(page, "Link geçersiz")).toBeVisible();
    await check("dead link", 2);
    await page.unroute(VIEW_REQUEST);
    await page.route(VIEW_REQUEST, refused(500, "INTERNAL"));
    await page.goto(LINK);
    await expect(button(page, "Yeniden dene")).toBeVisible();
    expect((await button(page, "Yeniden dene").boundingBox())?.height).toBe(48);
    await check("not loaded", 3);
  });

for (const width of WIDTHS)
  test(`the bar stays at the foot at ${width} px and the last line comes clear of it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const view of [KIT, PKT]) {
      await openStub(page, view);
      await fontsReady(page);
      const top = await bar(page).boundingBox();
      expect([top?.x, top?.width]).toEqual([0, width]);
      expect((top?.y ?? 0) + (top?.height ?? 0)).toBe(700);
      // The two buttons stand side by side, 52 px high, and what is under them fits in the bar.
      const [reject, approve] = [
        await button(page, "Reddet").boundingBox(),
        await button(page, "Onayla").boundingBox(),
      ];
      expect([reject?.height, approve?.height, reject?.y]).toEqual([52, 52, approve?.y]);
      expect((reject?.x ?? 0) + (reject?.width ?? 0)).toBeLessThan(approve?.x ?? 0);
      const spill = await bar(page).evaluate((n) => n.scrollHeight - n.clientHeight);
      expect(spill).toBe(0);

      await toTheEnd(page);
      expect(await bar(page).boundingBox()).toEqual(top);
      const last = await page.locator(".sv-ap-body > *").last().boundingBox();
      expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThan(top?.y ?? 0);
      // One measure for the bar, for the room under the page and for what the browser scrolls to.
      const room = await page.evaluate(() => [
        getComputedStyle(document.querySelector(".sv-ap-sheet") as Element).paddingBottom,
        getComputedStyle(document.documentElement).scrollPaddingBottom,
      ]);
      expect(room).toEqual([`${top?.height}px`, `${top?.height}px`]);
    }
  });

test("AC28.5: a PDF opens a tab of its own; the page and its open question stay as they were", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await page.context().route(FILE_REQUEST, picture);
  await openStub(page, TGS);
  await expect(page.locator(".sv-ap-tab")).toHaveText("Faturayı gösteryeni sekmede açılır");
  const link = pdfLink(page);
  await expect(link).toHaveAccessibleDescription("yeni sekmede açılır");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute(
    "href",
    `/documents/${TGS.documentId}/file?approval=${LINK.split("/").at(-1)}&lang=tr`,
  );
  await expect(showLink(page)).toHaveCount(0);
  await link.scrollIntoViewIfNeeded();
  const at = await scrolled(page);
  // Not at the top already: a page that jumps there would not be seen.
  expect(at).toBeGreaterThan(0);
  const opened = page.waitForEvent("popup");
  await link.click();
  const tab = await opened;
  await tab.waitForLoadState();
  await expect(pane(page)).toHaveCount(0);
  await tab.close();
  expect(await scrolled(page)).toBe(at);

  await button(page, "Reddet").click();
  const other = await page.context().newPage();
  await other.bringToFront();
  await other.close();
  await page.bringToFront();
  await expect(confirm(page)).toBeVisible();
  await expect(button(page, "Vazgeç")).toBeFocused();
  expect(await scrolled(page)).toBe(at);

  await button(page, "Vazgeç").click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator(".sv-ap-tab")).toHaveText("Show invoiceopens in a new tab");
  // A picture and an e-Fatura open here, so they do not say it.
  for (const view of [KIT, PNG]) {
    await openStub(page, view);
    await expect(page.locator(".sv-ap-tab")).toHaveCount(0);
  }
});

for (const width of WIDTHS)
  test(`the window's end moves nothing at ${width} px beside a PDF's link; opened late it looks the same`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: NOW });
    const view: ApprovalView = { ...PKT, expiresAt: KIT.expiresAt };
    await openStub(page, view, "own");
    const placesIn = async (language: string) => {
      await page.getByRole("button", { name: language }).click();
      return places(page);
    };
    const before = { en: await placesIn("English"), tr: await placesIn("Türkçe") };
    await pdfLink(page).focus();
    await page.clock.fastForward("05:13:00");
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(pdfLink(page)).toHaveCount(0);
    expect(await placesIn("English")).toEqual(before.en);
    expect(await placesIn("Türkçe")).toEqual(before.tr);

    await openStub(page, view, "own");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(button(page, "Onayla")).toBeDisabled();
    await expect(pdfLink(page)).toHaveCount(0);
    expect(await places(page)).toEqual(before.tr);
  });

test("AC28.6: the e-Fatura covers the screen; the page behind it is neither seen nor reached", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await openStub(page, KIT);
  await showLink(page).scrollIntoViewIfNeeded();
  const at = await scrolled(page);
  expect(at).toBeGreaterThan(0);
  await showLink(page).click();
  await expect(pane(page)).toBeFocused();
  expect(await pane(page).boundingBox()).toEqual({ x: 0, y: 0, width: 375, height: 640 });
  for (const behind of [".sv-strip", ".sv-ap-top h1", ".sv-ap-body", ".sv-ap-decision"])
    await expect(page.locator(behind)).toBeHidden();
  const raw = pane(page).getByRole("link", { name: "Ham XML'i indir" });
  expect((await raw.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(pane(page).getByRole("note")).toBeVisible();
  const reached = new Set<string>();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    reached.add(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
  }
  const seen = (await controls(page)).map((b) => b.name);
  expect(seen).toEqual(["Kapat", "Ham XML'i indir"]);
  // Between the two the browser's own place may come, whose text is the whole page.
  expect([...reached].filter((text) => text.length < 40 && !seen.includes(text))).toEqual([]);

  await page.mouse.move(180, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(200);
  expect(await scrolled(page)).toBe(at);
  // Chromium keeps the page still without the lock too, so the lock itself is read: a phone needs it.
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await button(page, "Kapat").click();
  await expect(showLink(page)).toBeFocused();
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
  expect(await scrolled(page)).toBe(at);
});

test("a picture's window fills what the viewer's title and tools leave", async ({ page }) => {
  await page.route(FILE_REQUEST, picture);
  for (const [width, height] of [
    [320, 568],
    [430, 932],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openStub(page, PNG);
    await showLink(page).click();
    const box = await windowOf(page).boundingBox();
    expect([box?.x, box?.width]).toEqual([0, width]);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(height, 0);
    expect(await pane(page).evaluate((n) => n.scrollHeight - n.clientHeight)).toBe(0);
  }
});

test("what was corrected stands field by field, not in five columns", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await openStub(page, TGS);
  const history = region(page).getByRole("list", { name: "Düzeltme geçmişi" });
  await expect(history.getByRole("listitem")).toHaveText([
    "Fatura tarihiEski15.11.2026Yeni15.12.2026operatör · 16.12 09:31",
    "DepartmanEskiİnsan KaynaklarıYeniPazarlamaoperatör · 16.12 09:31",
    "Satır 2 KDV'siEski5.210,00Yeni5.120,00operatör · 16.12 09:31",
  ]);
  await expect(history.locator("del")).toHaveCount(3);
  await button(page, "Elle düzeltildi: 3 alan").click();
  await expect(history).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 900 });
  await button(page, "Elle düzeltildi: 3 alan").click();
  await expect(region(page).getByRole("table", { name: "Düzeltme geçmişi" })).toBeVisible();
});

test("the amount comes before the deadline, 600 px at most in the middle; the strip's title leaves under 375 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 767, height: 900 });
  await openStub(page, KIT);
  await fontsReady(page);
  const y = async (selector: string) => (await page.locator(selector).boundingBox())?.y ?? 0;
  const order = [".sv-ap-state", ".sv-ap-top h1", ".sv-ap-amount", ".sv-ap-until", ".sv-standing"];
  const tops = await Promise.all(order.map(y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  const items = await page.locator(".sv-ap-table--items").boundingBox();
  expect([items?.x, items?.width]).toEqual([83.5, 600]);

  const title = page.locator(".sv-strip-title");
  await page.setViewportSize({ width: 375, height: 900 });
  expect((await title.boundingBox())?.width).toBeGreaterThan(60);
  await page.setViewportSize({ width: 374, height: 900 });
  expect((await title.boundingBox())?.width).toBeLessThanOrEqual(1);
  await expect(title).toHaveText("Fatura onayı");
});

test("#193: a heading and the sentence of the ended window take the focus without an outline", async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await openStub(page, KIT, "own");
  await button(page, "Onayla").focus();
  await page.clock.fastForward("05:13:00");
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCSS("outline-style", "none");

  await openStub(page, SRB);
  await page.route(DECISION_REQUEST, recorded("POSTED"));
  await button(page, "Onayla").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(heading(page, "Karar kaydedildi")).toBeFocused();
  await expect(heading(page, "Karar kaydedildi")).toHaveCSS("outline-style", "none");
});

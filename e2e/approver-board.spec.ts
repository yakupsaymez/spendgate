// Slice 28: the sizes of the phone boards (docs/ROADMAP.md, done criterion of the UI slices) after the
// roundings of docs/DESIGN.md §3 and §5. They hold up to 767 px; from 768 px on the page keeps the
// sizes of Slice 27.
import type { ApprovalView } from "../src/client/api";
import {
  button,
  DECISION_REQUEST,
  FILE_REQUEST,
  fontsReady,
  GAD,
  KIT,
  LINK,
  openPicture,
  openStub,
  PNG,
  pane,
  picture,
  recorded,
  refused,
  showLink,
  TGS,
  VIEW_REQUEST,
} from "./support/approval-view";
import { expect, type Locator, type Page, test } from "./support/test";

const UNKNOWN = "00000000-0000-4000-8000-000000000000";
const testRoot: ApprovalView = {
  ...KIT,
  signature: { status: "VALID", trust: "TEST", signerName: "Deneme", signerId: "123******45" },
};

const box = async (part: Locator) => {
  await fontsReady(part.page());
  const b = await part.boundingBox();
  if (!b) throw new Error("not on the page");
  return b;
};
/** From the foot of one box to the head of the next. */
const between = async (above: Locator, under: Locator) => {
  const a = await box(above);
  return Number(((await box(under)).y - a.y - a.height).toFixed(1));
};
const size = (part: Locator) => part.evaluate((n) => getComputedStyle(n).fontSize);
const phone = (page: Page) => page.setViewportSize({ width: 375, height: 812 });

const state = (page: Page) => page.locator(".sv-ap-state");
const title = (page: Page) => page.locator(".sv-ap h1");
const itemsRow = (page: Page) => page.locator(".sv-ap-items-title");
const items = (page: Page) => page.locator(".sv-ap-table--items");

test("the decision page: the strip, the budget line, the checks, the history and the items", async ({
  page,
}) => {
  await phone(page);
  await openStub(page, KIT);
  expect.soft(await between(state(page), title(page))).toBe(6);
  expect.soft(await between(itemsRow(page), items(page))).toBe(6);
  // From the end of "Savak" to the first letter of the page's name; its first pixel is padding.
  const logo = await box(page.locator(".sv-logo"));
  const name = await box(page.locator(".sv-strip-title"));
  expect.soft(name.x + 1 - logo.x - logo.width).toBeCloseTo(18, 1);
  // Both rows with a mark are as high as the mark's own box.
  for (const row of await page.locator(".sv-ap-checks li:has(.sv-mark)").all())
    expect.soft((await box(row)).height).toBe(24);

  await openStub(page, testRoot);
  expect
    .soft(await page.locator(".sv-ap-test-root").evaluate((n) => getComputedStyle(n).lineHeight))
    .toBe("20px");

  await openStub(page, TGS);
  const words = await page.locator(".sv-ap-history-title button").evaluate((n) => {
    const range = document.createRange();
    range.selectNodeContents(n.firstChild as Node);
    return range.getBoundingClientRect().right;
  });
  expect.soft((await box(page.locator(".sv-ap-arrow"))).x - words).toBeCloseTo(15, 1);

  await openStub(page, GAD);
  expect.soft((await box(itemsRow(page))).height).toBe(28);
  expect.soft(await size(page.locator(".sv-ap-no-file"))).toBe("15px");
});

test("when the window ends the items keep their place, though the link has left", async ({
  page,
}) => {
  await phone(page);
  await page.clock.setFixedTime(new Date(new Date(PNG.expiresAt).getTime() + 60_000));
  await openStub(page, PNG, "own");
  await expect(showLink(page)).toHaveCount(0);
  expect.soft((await box(itemsRow(page))).height).toBe(44);
  expect.soft(await between(itemsRow(page), items(page))).toBe(6);
});

test("the open invoice: its tools, its close button and the stored fields", async ({ page }) => {
  await openPicture(page, 375);
  for (const name of ["Uzaklaştır", "Yakınlaştır"]) {
    const tool = pane(page).getByRole("button", { name });
    expect.soft(await size(tool)).toBe("19px");
    expect.soft(await box(tool)).toMatchObject({ width: 44, height: 44 });
  }
  for (const [language, fit, close] of [
    ["Türkçe", "Sığdır", "Kapat"],
    ["English", "Fit", "Close"],
  ] as const) {
    if (language === "English") {
      await button(page, "Kapat").click();
      await page.getByRole("button", { name: language }).click();
      await page.getByRole("button", { name: "Show invoice" }).click();
    }
    const fitting = pane(page).getByRole("button", { name: fit, exact: true });
    expect.soft(await fitting.evaluate((n) => getComputedStyle(n).paddingLeft)).toBe("12px");
    const { width, height } = await box(fitting);
    expect.soft(width).toBeGreaterThanOrEqual(44);
    expect.soft(height).toBe(44);
    const closing = pane(page).getByRole("button", { name: close, exact: true });
    expect.soft(await size(closing)).toBe("14px");
    expect.soft((await box(closing)).height).toBe(44);
  }

  await page.evaluate(() => localStorage.clear());
  await openStub(page, KIT);
  await showLink(page).click();
  for (const row of await page.locator(".sv-ap-fields div").all())
    expect.soft(await between(row.locator("dt"), row.locator("dd"))).toBe(2);
});

test("the receipt's stamps, a dead link and a page that did not come", async ({ page }) => {
  await phone(page);
  await page.route(DECISION_REQUEST, recorded("POSTED"));
  await openStub(page, KIT);
  await button(page, "Onayla").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Onayla" }).click();
  expect.soft(await size(page.locator(".sv-stamp span").first())).toBe("12.5px");

  for (const [status, code] of [
    [410, "TOKEN_GONE"],
    [429, "RATE_LIMITED"],
  ] as const) {
    await page.unroute(VIEW_REQUEST);
    await page.route(VIEW_REQUEST, refused(status, code));
    await page.goto(LINK);
    if (status === 410) {
      await title(page).waitFor();
      expect.soft(await between(title(page), page.locator(".sv-ap-short p").first())).toBe(12);
    } else expect.soft(await size(page.getByRole("alert"))).toBe("15px");
  }
});

test("the page of a file that did not open: its title, the strip and two sentences", async ({
  page,
}) => {
  await phone(page);
  await page.goto(`/documents/${UNKNOWN}/file?approval=x&lang=tr`);
  const heading = page.getByRole("heading", { level: 1, name: "Link geçersiz" });
  expect.soft(await size(heading)).toBe("22px");
  expect.soft(await size(page.locator("header"))).toBe("22px");
  expect.soft(await between(page.locator("p").first(), page.locator("p").last())).toBe(8);
});

test("from 768 px on the page keeps its own sizes", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.route(FILE_REQUEST, picture);
  await openStub(page, KIT);
  expect.soft(await between(state(page), title(page))).toBe(10);
  expect.soft(await between(itemsRow(page), items(page))).toBe(0);
  await openStub(page, PNG);
  await showLink(page).click();
  expect.soft(await size(pane(page).getByRole("button", { name: "Yakınlaştır" }))).toBe("15px");
  expect.soft(await size(pane(page).getByRole("button", { name: "Kapat" }))).toBe("13.5px");
});

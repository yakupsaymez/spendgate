// Slice 27: what the Savak pages paint and measure (AC27.9, AC27.13, AC27.14, L234, decision 6, C-7).
// The invoice's own pane is measured with its commit; here `.fp-view` is still the Desk's.
import { E2E_OPERATOR } from "../playwright.config";
import type { ApprovalView } from "../src/client/api";
import {
  button,
  DECISION_REQUEST,
  heading,
  KIT,
  NOW,
  openStub,
  PKT,
  recorded,
  refused,
  region,
  TGS,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";
import { login, logout, tr } from "./support/ui";

const GROUND = "rgb(216, 214, 205)"; // --sv-ground
const WHITE = "rgb(255, 255, 255)"; // --bg, the old screens' ground
const NONE = "rgba(0, 0, 0, 0)";

/** What the browser paints outside the page's own box: overscroll and the bars of iOS Safari. */
const grounds = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, document.body].map((n) => getComputedStyle(n).backgroundColor),
  );

test("AC27.14: Giriş paints the ground behind the page; an old screen keeps its white one", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  expect(await grounds(page)).toEqual([GROUND, GROUND]);

  await login(page, E2E_OPERATOR);
  expect(await grounds(page)).toEqual([NONE, WHITE]);

  await logout(page);
  expect(await grounds(page)).toEqual([GROUND, GROUND]);
});

type Box = { name: string; x: number; y: number; width: number; height: number };

/** Every control of the page but the old pane's, with its box. */
const controls = (page: Page): Promise<Box[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll(".sv-page button, .sv-page a:not(.sv-skip)")]
      .filter((n) => n.closest(".fp-view") === null)
      .map((n) => {
        const { x, y, width, height } = n.getBoundingClientRect();
        return { name: n.textContent ?? "", x, y, width, height };
      }),
  );

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

async function expectTouchable(page: Page, floor: number) {
  const boxes = await controls(page);
  expect(boxes.length).toBeGreaterThan(3);
  expect(boxes.filter((b) => b.height < floor || b.width < floor)).toEqual([]);
  const pairs = boxes.flatMap((a, i) => boxes.slice(i + 1).map((b) => [a, b] as const));
  expect(pairs.filter(([a, b]) => overlap(a, b)).map(([a, b]) => [a.name, b.name])).toEqual([]);
}

const heightOf = async (page: Page, name: string) =>
  (await button(page, name).boundingBox())?.height;

for (const width of [375, 768, 1024, 1440]) {
  test(`AC27.13, L234: the approver's controls at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openStub(page, TGS);
    const decision = width < 768 ? 52 : 44;
    const floor = width < 768 ? 44 : width < 1200 ? 40 : 32;
    for (const name of ["Onayla", "Reddet"]) expect(await heightOf(page, name)).toBe(decision);
    await expectTouchable(page, floor);
    await button(page, "Reddet").click();
    for (const name of ["Reddet", "Vazgeç"]) expect(await heightOf(page, name)).toBe(decision);
    await expectTouchable(page, floor);
  });
}

/** The top edge of each named place, to compare before and after. */
const tops = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        ".sv-ap button, .sv-ap h1, .sv-ap h2, .sv-ap table, .sv-ap dl, .sv-ap-checks",
      ),
    ].map((n) => `${n.tagName} ${Math.round(n.getBoundingClientRect().top * 10) / 10}`),
  );

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`decision 6: the longest error moves nothing at ${width} px, TR and EN`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openStub(page, KIT);
    await button(page, "Onayla").click();
    await page.route(DECISION_REQUEST, refused(429, "RATE_LIMITED"));
    for (const [language, ok] of [
      ["Türkçe", "Onayla"],
      ["English", "Approve"],
    ] as const) {
      await page.getByRole("button", { name: language }).click();
      const asked = page.getByRole("alertdialog");
      // Asked again: the error of the round before is gone.
      await asked.getByRole("button").nth(1).click();
      await page.getByRole("button", { name: ok, exact: true }).click();
      await expect(asked.getByRole("alert")).toHaveCount(0);
      const before = await tops(page);
      await asked.getByRole("button", { name: ok, exact: true }).click();
      await expect(asked.getByRole("alert")).toBeVisible();
      expect(await tops(page)).toEqual(before);
    }
  });

  test(`AC27.9: the window's end moves nothing at ${width} px, TR and EN`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: NOW });
    const view: ApprovalView = { ...PKT, expiresAt: KIT.expiresAt };
    await openStub(page, view, "own");
    const placesIn = async (language: string) => {
      await page.getByRole("button", { name: language }).click();
      return tops(page);
    };
    const before = { tr: await placesIn("Türkçe"), en: await placesIn("English") };
    await page.clock.fastForward("05:13:00");
    await expect(page.getByRole("alert")).toHaveText(
      "The approval window has ended; ask the operator to submit the document again.",
    );
    expect(await placesIn("English")).toEqual(before.en);
    expect(await placesIn("Türkçe")).toEqual(before.tr);
    await expect(page.getByRole("alert")).toHaveText(
      "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin.",
    );
  });
}

/** How far the page can be scrolled sideways. */
const sideways = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

for (const width of [320, 375, 768]) {
  test(`decision 1: nothing scrolls sideways at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route(DECISION_REQUEST, recorded("REJECTED"));
    for (const view of [KIT, TGS, PKT]) {
      await openStub(page, view);
      await expect(button(page, "Onayla")).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await button(page, "Reddet").click();
      expect(await sideways(page)).toBe(0);
      await button(page, "Reddet").click();
      await expect(heading(page, "Karar kaydedildi")).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await page.getByRole("button", { name: "English" }).click();
      await expect(region(page, "en")).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await page.getByRole("button", { name: "Türkçe" }).click();
    }
  });
}

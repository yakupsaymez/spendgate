// Slice 27: what the Savak pages paint and measure (AC27.9, AC27.13, AC27.14, L234, decision 6, C-7).
import { E2E_OPERATOR } from "../playwright.config";
import type { ApprovalView } from "../src/client/api";
import {
  button,
  controls,
  DECISION_REQUEST,
  drawn,
  expectTouchable,
  fontsReady,
  heading,
  KIT,
  LINK,
  measure,
  NOW,
  openPicture,
  openStub,
  PKT,
  pane,
  places,
  recorded,
  refused,
  region,
  showLink,
  sideways,
  TGS,
  VIEW_REQUEST,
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

const heightOf = async (page: Page, name: string) => {
  await fontsReady(page);
  return (await button(page, name).boundingBox())?.height;
};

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
    // On the phone the question is a sheet over the page: only its two buttons can be touched.
    await expectTouchable(page, floor, width < 768 ? 2 : 4);
    if (width < 768) expect(await controls(page)).toHaveLength(2);
  });

  test(`AC27.13: the invoice's own controls at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const link = width < 768 ? 44 : 40;
    for (const [view, name] of [
      [KIT, "Ham XML'i indir"],
      [TGS, "Yeni sekmede aç"],
    ] as const) {
      await openStub(page, view);
      if (width < 768 && view === TGS) {
        // AC28.5: a PDF has no pane on the phone, its link opens the tab.
        const tab = await region(page).getByRole("link", { name: "Faturayı göster" }).boundingBox();
        expect(tab?.height).toBeGreaterThanOrEqual(44);
        await expectTouchable(page, 44);
        continue;
      }
      if ((await pane(page).count()) === 0) {
        expect(await heightOf(page, "Faturayı göster")).toBe(link);
        await expectTouchable(page, width < 768 ? 44 : 40);
        await showLink(page).click();
      }
      const box = await pane(page).getByRole("link", { name }).boundingBox();
      expect(box?.height).toBe(link);
      expect(await heightOf(page, "Kapat")).toBe(width < 1200 ? link : 26);
      if (width < 768) {
        // The viewer covers the page: these two are all that can be touched.
        await expectTouchable(page, 44, 2);
        expect((await controls(page)).map((b) => b.name)).toEqual(["Kapat", name]);
      } else await expectTouchable(page, width < 1200 ? 40 : 32);
    }
    // A picture has no link; its tools are as high as every tool.
    await openPicture(page, width);
    const tool = width < 768 ? 44 : width < 1200 ? 40 : 34;
    for (const name of ["Uzaklaştır", "Yakınlaştır", "Sığdır"])
      expect(await heightOf(page, name)).toBe(tool);
    await expectTouchable(page, width < 768 ? 44 : width < 1200 ? 40 : 32);
  });
}

test("ADR-0028 §5: from 1200 px on a picture's window is an upright page: a short one stands at its top, a long one scrolls inside", async ({
  page,
}) => {
  for (const [w, h] of [
    [1240, 1754],
    [1600, 900],
    [1240, 4000],
  ] as const) {
    await openPicture(page, 1440, drawn(w, h));
    const m = await measure(page);
    expect(m.window.height / m.window.width).toBeCloseTo(297 / 210, 2);
    expect(m.picture.width).toBeCloseTo(m.inner, 0);
    expect(m.picture.y - m.window.y).toBeLessThanOrEqual(2);
    expect(m.ground).toBe("rgb(201, 199, 189)"); // --sv-surface-2
    expect(m.sideways).toBe(0);
    if (h === 4000) expect(m.down).toBeGreaterThan(500);
    else expect(m.down).toBe(0);
  }
});

test("the places are measured in the page's own fonts, however late they come", async ({
  page,
}) => {
  await page.route("**/*.woff2", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  // The document comes after the load event, which would wait for the fonts it asks for.
  await page.clock.setFixedTime(NOW);
  await page.route(VIEW_REQUEST, async (route) => {
    await page.waitForLoadState("load");
    await route.fulfill({ json: PKT });
  });
  await page.goto(LINK);
  await page.locator(".sv-ap-top h1").waitFor();
  const first = await places(page);
  await fontsReady(page);
  expect(await places(page)).toEqual(first);
});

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
      const asked = page.getByRole("alertdialog");
      // The phone's sheet covers the language, so there the question is left first.
      if (width < 768) await asked.getByRole("button").nth(1).click();
      await page.getByRole("button", { name: language }).click();
      // Asked again: the error of the round before is gone.
      if (width >= 768) await asked.getByRole("button").nth(1).click();
      await page.getByRole("button", { name: ok, exact: true }).click();
      await expect(asked.getByRole("alert")).toHaveCount(0);
      const before = await places(page);
      await asked.getByRole("button", { name: ok, exact: true }).click();
      await expect(asked.getByRole("alert")).toBeVisible();
      expect(await places(page)).toEqual(before);
    }
  });
}

// The invoice is closed at the first five widths (an e-Fatura never opens by itself) and open at the
// last two, where its column stays empty (ADR-0028 §3).
for (const [width, open] of [
  [320, false],
  [375, false],
  [768, false],
  [1024, false],
  [1440, false],
  [1200, true],
  [1440, true],
] as const) {
  const state = open ? "open" : "closed";
  test(`AC27.9: the window's end moves nothing at ${width} px, invoice ${state}, TR and EN`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: NOW });
    const view: ApprovalView = { ...PKT, expiresAt: KIT.expiresAt };
    await openStub(page, open ? view : { ...view, file: KIT.file }, "own");
    await expect(pane(page)).toHaveCount(open ? 1 : 0);
    await expect(showLink(page)).toHaveCount(open ? 0 : 1);
    const placesIn = async (language: string) => {
      await page.getByRole("button", { name: language }).click();
      return places(page);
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
    await expect(pane(page)).toHaveCount(0);
    await expect(showLink(page)).toHaveCount(0);
    await expect(region(page).getByRole("button")).toHaveText(["Reddet", "Onayla"]);
    if (!open) return;
    // F2: the empty column keeps its line down the whole page and says nothing.
    const column = page.locator(".sv-ap-pane-gone");
    await expect(column).toBeEmpty();
    await expect(column).toHaveCSS("border-left-style", "solid");
    const box = await column.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBe(width);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThanOrEqual(900);
  });
}

for (const width of [768, 1024, 1199]) {
  test(`ADR-0028 §3: at ${width} px the open invoice closes and what is under it moves up`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: NOW });
    await openStub(page, { ...PKT, expiresAt: KIT.expiresAt }, "own");
    const closed = await places(page);
    await showLink(page).click();
    expect(await places(page)).not.toEqual(closed);
    await page.clock.fastForward("05:13:00");
    await expect(pane(page)).toHaveCount(0);
    expect(await places(page)).toEqual(closed);
    await expect(page.locator(".sv-ap-pane-gone")).toBeHidden();
  });
}

test("AC28.5: at 768 px a PDF opens inside the page; scrolled back, the strip and the decision are there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await openStub(page, TGS);
  await expect(pane(page)).toHaveCount(0);
  await showLink(page).click();
  // The focus goes to the invoice, and the page may scroll a little for it.
  await expect(pane(page)).toBeFocused();
  await expect(pane(page)).toHaveCSS("position", "static");
  await fontsReady(page);
  const [top, invoice] = [
    await page.locator(".sv-ap-top").boundingBox(),
    await pane(page).boundingBox(),
  ];
  expect([invoice?.x, invoice?.width]).toEqual([0, 768]);
  expect(invoice?.y).toBe((top?.y ?? 0) + (top?.height ?? 0));

  await page.mouse.move(384, 450);
  await page.mouse.wheel(0, -2_000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator(".sv-strip")).toBeInViewport({ ratio: 1 });
  for (const name of ["Reddet", "Onayla"]) {
    await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    await button(page, name).click();
    await expect(button(page, "Vazgeç")).toBeFocused();
    await expect(pane(page)).toBeVisible();
    await button(page, "Vazgeç").click();
  }
});

for (const width of [320, 375, 768]) {
  test(`decision 1: nothing scrolls sideways at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route(DECISION_REQUEST, recorded("REJECTED"));
    for (const view of [KIT, TGS, PKT]) {
      await openStub(page, view);
      await expect(button(page, "Onayla")).toBeVisible();
      expect(await sideways(page)).toBe(0);
      // On the phone the viewer covers the decision, and a PDF opens a tab instead (AC28.5).
      const covers = width < 768 && view === KIT;
      if (width >= 768 || covers) await showLink(page).click();
      expect(await sideways(page)).toBe(0);
      if (covers) await button(page, "Kapat").click();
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

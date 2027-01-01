// Slice 28 (AC28.7): up to 767 px the approver's question is a sheet from the foot of the screen. The
// words are spelled out here on purpose, not read from the dictionary.
import {
  button,
  confirm,
  DECISION_REQUEST,
  EXPIRED,
  FILE_REQUEST,
  gate,
  KIT,
  NO_ANSWER,
  NOW,
  openStub,
  PKT,
  PNG,
  pane,
  picture,
  refused,
  SRB,
  says,
  showLink,
  sideways,
  TOO_MANY,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const veil = (page: Page) => page.locator(".sv-ap-veil");
const boxOf = async (page: Page, name: string) => {
  const box = await button(page, name).boundingBox();
  if (!box) throw new Error(`${name} is not laid out`);
  return box;
};
const scrolled = (page: Page) => page.evaluate(() => scrollY);
const focusInside = (page: Page) =>
  confirm(page).evaluate((n) => n.contains(document.activeElement));

/** Turns the wheel over a point and waits until a scroll would have been drawn. */
async function wheel(page: Page, x: number, y: number, by: number) {
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, by);
  await page.waitForTimeout(200);
}

for (const width of [320, 375, 430, 767]) {
  test(`AC28.7: at ${width} px the question comes from the foot on Vazgeç; Esc and Vazgeç leave it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openStub(page, KIT);
    for (const name of ["Onayla", "Reddet"]) {
      for (const leave of ["Escape", "Vazgeç"]) {
        await button(page, name).click();
        await expect(confirm(page)).toHaveAttribute("aria-modal", "true");
        await expect(button(page, "Vazgeç")).toBeFocused();
        const sheet = await confirm(page).boundingBox();
        expect([sheet?.x, sheet?.width]).toEqual([0, width]);
        expect((sheet?.y ?? 0) + (sheet?.height ?? 0)).toBe(900);
        expect(await veil(page).boundingBox()).toEqual({ x: 0, y: 0, width, height: 900 });

        // One under the other, the main one first, each as wide as the content (600 at most).
        const [main, cancel] = [await boxOf(page, name), await boxOf(page, "Vazgeç")];
        expect([main.height, cancel.height]).toEqual([52, 52]);
        expect(cancel.y).toBeGreaterThanOrEqual(main.y + main.height + 10);
        expect([main.x, main.width]).toEqual([cancel.x, cancel.width]);
        expect(main.width).toBeCloseTo(Math.min(600, width - 32), 1);
        expect(main.x).toBeCloseTo((width - main.width) / 2, 1);
        expect(await sideways(page)).toBe(0);

        if (leave === "Escape") await page.keyboard.press("Escape");
        else await button(page, "Vazgeç").click();
        await expect(confirm(page)).toHaveCount(0);
        await expect(veil(page)).toHaveCount(0);
        await expect(button(page, name)).toBeFocused();
      }
    }
  });
}

test("the question's title is 22 px in the sheet and 19 px in its place on the page", async ({
  page,
}) => {
  await openStub(page, KIT);
  for (const name of ["Onayla", "Reddet"]) {
    await button(page, name).click();
    const title = confirm(page).getByRole("heading", { level: 2 });
    for (const [width, size] of [
      [375, "22px"],
      [767, "22px"],
      [768, "19px"],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await expect(title, `${name} at ${width} px`).toHaveCSS("font-size", size);
    }
    await button(page, "Vazgeç").click();
  }
});

test("the sheet repeats what is decided: supplier, budget and amount, TR and EN", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const facts = confirm(page).locator("dl > div");
  await openStub(page, KIT);
  await button(page, "Onayla").click();
  await expect(facts).toHaveText([
    `Tedarikçi${KIT.supplierName}`,
    "BütçeTesis ve İdari İşler · Aralık 2026",
    "Tutar (KDV hariç)143.560,45 ₺",
  ]);
  await button(page, "Vazgeç").click();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(facts).toHaveText([
    `Supplier${KIT.supplierName}`,
    "BudgetTesis ve İdari İşler · December 2026",
    "Amount (excl. VAT)₺143,560.45",
  ]);
  // Without a supplier name the invoice number stands for it, as in the page's heading.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Türkçe" }).click();
  await openStub(page, SRB);
  await button(page, "Reddet").click();
  await expect(facts.first()).toHaveText("Fatura noSRB2026000000057");

  // From 768 px on the same facts are beside the question already.
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(facts).toHaveCount(0);
});

test("Tab goes round inside the sheet, also from outside it and while the decision is sent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await openStub(page, KIT);
  await button(page, "Reddet").click();
  for (const [key, name] of [
    ["Tab", "Reddet"],
    ["Tab", "Vazgeç"],
    ["Shift+Tab", "Reddet"],
    ["Shift+Tab", "Vazgeç"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(button(page, name)).toBeFocused();
  }
  // A touch on the sheet's words takes the focus off the buttons; Tab brings it back.
  await confirm(page).getByRole("heading").click();
  await page.keyboard.press("Tab");
  expect(await focusInside(page)).toBe(true);

  const sent = gate();
  await page.route(DECISION_REQUEST, async (route) => {
    await sent.opened;
    await refused(429, "RATE_LIMITED")(route);
  });
  await button(page, "Reddet").click();
  await expect(confirm(page).getByRole("status")).toHaveText("Karar gönderiliyor…");
  for (const key of ["Tab", "Shift+Tab", "Escape"]) {
    await page.keyboard.press(key);
    await expect(page.locator("body")).toBeFocused();
    await expect(confirm(page)).toBeVisible();
  }
  sent.open();
  await expect(says(page, TOO_MANY)).toBeVisible();
  await expect(button(page, "Reddet")).toBeFocused();
});

for (const [width, name] of [
  [320, "Onayla"],
  [375, "Reddet"],
] as const)
  test(`AC28.7: at ${width} px, after 429 and a cut answer the focus is on ${name} and nothing moved`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openStub(page, KIT);
    await button(page, name).click();
    const before = [await boxOf(page, name), await boxOf(page, "Vazgeç")];
    const height = (await confirm(page).boundingBox())?.height;
    for (const [answer, words] of [
      [refused(429, "RATE_LIMITED"), TOO_MANY],
      [(route: Parameters<ReturnType<typeof refused>>[0]) => route.abort(), NO_ANSWER],
    ] as const) {
      await page.unroute(DECISION_REQUEST);
      await page.route(DECISION_REQUEST, answer);
      await button(page, name).click();
      await expect(says(page, words)).toBeVisible();
      await expect(button(page, name)).toBeFocused();
      expect([await boxOf(page, name), await boxOf(page, "Vazgeç")]).toEqual(before);
      expect((await confirm(page).boundingBox())?.height).toBe(height);
    }
  });

test("the page behind the sheet keeps still, and the veil is no button", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await openStub(page, KIT);
  await wheel(page, 180, 200, 120);
  const at = await scrolled(page);
  expect(at).toBeGreaterThan(50);
  await button(page, "Onayla").click();
  await wheel(page, 180, 10, 200);
  await wheel(page, 180, 600, 200);
  expect(await scrolled(page)).toBe(at);
  await page.mouse.click(180, 10);
  await expect(confirm(page)).toBeVisible();
  await button(page, "Vazgeç").click();
  expect(await scrolled(page)).toBe(at);
  await wheel(page, 180, 200, 60);
  expect(await scrolled(page)).toBeGreaterThan(at);
});

test("turned to 956 px the veil and the trap go, the question and its error stay; and back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await openStub(page, KIT);
  await page.route(DECISION_REQUEST, refused(429, "RATE_LIMITED"));
  await button(page, "Reddet").click();
  await button(page, "Reddet").click();
  await expect(says(page, TOO_MANY)).toBeVisible();

  await page.setViewportSize({ width: 956, height: 440 });
  await expect(veil(page)).toHaveCount(0);
  await expect(confirm(page)).not.toHaveAttribute("aria-modal");
  await expect(confirm(page)).toHaveCSS("position", "static");
  await expect(confirm(page)).toBeInViewport();
  await expect(says(page, TOO_MANY)).toBeVisible();
  await button(page, "Vazgeç").focus();
  await page.keyboard.press("Tab");
  expect(await focusInside(page)).toBe(false);
  await wheel(page, 300, 300, 100);
  expect(await scrolled(page)).toBeGreaterThan(0);

  // The focus is outside now: the sheet takes it in.
  await page.setViewportSize({ width: 440, height: 956 });
  await expect(confirm(page)).toHaveAttribute("aria-modal", "true");
  await expect(veil(page)).toBeVisible();
  await expect(says(page, TOO_MANY)).toBeVisible();
  expect(await focusInside(page)).toBe(true);
});

test("at 320 × 480 the sheet scrolls inside itself, from its title to Vazgeç", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await openStub(page, KIT);
  await button(page, "Reddet").click();
  await expect(button(page, "Vazgeç")).toBeInViewport({ ratio: 1 });
  const sheet = await confirm(page).evaluate((n) => ({
    height: n.getBoundingClientRect().height,
    more: n.scrollHeight - n.clientHeight,
  }));
  expect(sheet.height).toBeLessThanOrEqual(480);
  expect(sheet.more).toBeGreaterThan(0);
  await wheel(page, 160, 300, -600);
  await expect(confirm(page).getByRole("heading")).toBeInViewport({ ratio: 1 });
  await wheel(page, 160, 300, 600);
  await expect(button(page, "Vazgeç")).toBeInViewport({ ratio: 1 });
  expect(await scrolled(page)).toBe(0);
});

test("the window's end closes the sheet with its veil; the focus goes to the sentence", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await page.clock.install({ time: NOW });
  await openStub(page, KIT, "own");
  await button(page, "Onayla").click();
  await expect(veil(page)).toBeVisible();
  await page.clock.fastForward("05:13:00");
  await expect(confirm(page)).toHaveCount(0);
  await expect(veil(page)).toHaveCount(0);
  await expect(says(page, EXPIRED)).toBeFocused();
  await expect(says(page, EXPIRED)).toBeInViewport({ ratio: 1 });
  await wheel(page, 180, 200, 60);
  expect(await scrolled(page)).toBeGreaterThan(0);
});

test("turned to a phone with both open, the invoice covers the question and gives it back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 956, height: 900 });
  await page.route(FILE_REQUEST, picture);
  await openStub(page, PNG);
  await showLink(page).click();
  await button(page, "Reddet").click();
  await page.setViewportSize({ width: 440, height: 900 });
  await expect(pane(page)).toBeVisible();
  await expect(confirm(page)).toBeHidden();
  // The styles turn before the page's own state does; the class says that the state has turned too.
  await expect(page.locator("html.sv-ap-shows")).toHaveCount(1);
  // The covered question does not hear the keys.
  await page.keyboard.press("Escape");
  await button(page, "Kapat").click();
  await expect(confirm(page)).toBeVisible();
  await expect(button(page, "Vazgeç")).toBeFocused();
});

test("turned to a phone, an open PDF leaves its pane and only the question is there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 956, height: 900 });
  await openStub(page, PKT);
  await showLink(page).click();
  await button(page, "Reddet").click();
  await page.setViewportSize({ width: 440, height: 900 });
  await expect(pane(page)).toHaveCount(0);
  await expect(confirm(page)).toHaveAttribute("aria-modal", "true");
  expect(await focusInside(page)).toBe(true);
  await page.setViewportSize({ width: 956, height: 900 });
  await expect(pane(page)).toBeVisible();
  await expect(confirm(page)).toBeVisible();
});

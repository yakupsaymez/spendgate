// Fingers on the picture of an invoice (AC27.4, AC28.4): one scrolls it by the browser itself, two
// and a double tap enlarge it on the phone. Safari is tried in the iOS Simulator before the merge and
// on a real iPhone after it (ADR-0030 §9).
import {
  button,
  drawn,
  KIT,
  measure,
  openPicture,
  openStub,
  pane,
  shown,
  sideways,
  swipe,
  windowOf,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const STEPS = [100, 125, 150, 200, 250, 300, 400];

const PHONE_NAMES = [
  "Faturanın görüntüsü. İki parmakla ya da çift dokunuşla yakınlaştırın; büyükken sürükleyin.",
  "Picture of the invoice. Pinch or double-tap to zoom; drag when enlarged.",
] as const;
const WIDE_NAMES = [
  "Faturanın görüntüsü. Yakınlaştırmak için Ctrl ya da Cmd ile tekerleği çevirin; büyükken sürükleyin.",
  "Picture of the invoice. Hold Ctrl or Cmd and turn the wheel to zoom; drag when enlarged.",
] as const;

for (const [width, [tr, en]] of [
  [375, PHONE_NAMES],
  [767, PHONE_NAMES],
  [768, WIDE_NAMES],
] as const)
  test(`AC28.4: at ${width} px the picture's window is named by what can be done there, TR and EN`, async ({
    page,
  }) => {
    await openPicture(page, width);
    const frame = pane(page).locator(".sv-ap-frame--picture");
    await expect(frame).toHaveAccessibleName(tr);
    // The phone's viewer covers the strip: the language is changed on the page behind it.
    await button(page, "Kapat").click();
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("button", { name: "Show invoice", exact: true }).click();
    await expect(frame).toHaveAccessibleName(en);
  });

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });
  for (const clicks of [0, 3])
    test(`a finger scrolls by itself at %${STEPS[clicks]}: no jump, no further than it went`, async ({
      page,
    }) => {
      await openPicture(page, 1024);
      for (let i = 0; i < clicks; i++) await button(page, "Yakınlaştır").click();
      await windowOf(page).evaluate((n) => n.scrollBy(0, 100));
      const { from, seen } = await swipe(page, 40);
      for (const { left, top } of seen) {
        expect(top - from.top).toBeGreaterThanOrEqual(0);
        expect(top - from.top).toBeLessThanOrEqual(40);
        expect(left - from.left).toBeGreaterThanOrEqual(0);
        expect(left - from.left).toBeLessThanOrEqual(40);
      }
      // The first 5 px are too few for the browser, so whatever moved then was moved by the page.
      expect([seen[0]?.left, seen[0]?.top]).toEqual([from.left, from.top]);
      expect(seen.at(-1)?.top).toBeGreaterThan(from.top);
    });
});

type Point = { x: number; y: number };

/** Real fingers on the screen, sent to the browser itself; `move` and `down` name all that lie on it. */
async function hand(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
    });
  return {
    down: (...points: Point[]) => send("touchStart", points),
    move: (...points: Point[]) => send("touchMove", points),
    up: (...left: Point[]) => send("touchEnd", left),
    tap: async (at: Point) => {
      await send("touchStart", [at]);
      await send("touchEnd", []);
    },
  };
}
type Hand = Awaited<ReturnType<typeof hand>>;

/** Two fingers, `apart` px from each other, on a slant around their middle. */
const pair = ({ x, y }: Point, apart: number): [Point, Point] => [
  { x: x - apart * 0.3, y: y - apart * 0.4 },
  { x: x + apart * 0.3, y: y + apart * 0.4 },
];

/** Two fingers around `at` go from `from` to `to` px apart, in ten moves. */
async function pinch(fingers: Hand, at: Point, from: number, to: number) {
  await fingers.down(...pair(at, from));
  for (let i = 1; i <= 10; i++) await fingers.move(...pair(at, from + ((to - from) * i) / 10));
  await fingers.up();
}

const level = (page: Page) => pane(page).locator("[aria-live=polite]");
const scale = (page: Page) => page.evaluate(() => visualViewport?.scale);

/** Which place of the drawn picture (0–1) lies under a point of the screen, and how large it is. */
async function under(page: Page, { x, y }: Point) {
  const p = await shown(page);
  return { x: (x - p.x) / p.width, y: (y - p.y) / p.height, width: p.width, height: p.height };
}
async function expectKept(page: Page, at: Point, before: { x: number; y: number }) {
  const after = await under(page, at);
  expect(Math.abs(after.x - before.x) * after.width).toBeLessThanOrEqual(1);
  expect(Math.abs(after.y - before.y) * after.height).toBeLessThanOrEqual(1);
}

/** A point of the window, as parts of its size. */
async function placeAt(page: Page, x: number, y: number): Promise<Point> {
  const { window: box } = await measure(page);
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("AC28.4: two fingers enlarge the picture alone; the place under them stays", async ({
    page,
  }) => {
    for (const width of [320, 375]) {
      await openPicture(page, width);
      const fingers = await hand(page);
      const first = await measure(page);
      for (const [x, y] of [
        [0.5, 0.5],
        [0.35, 0.4],
        [0.7, 0.65],
      ] as const) {
        const at = await placeAt(page, x, y);
        const before = await under(page, at);
        await pinch(fingers, at, 60, 120);
        await expect(level(page)).toHaveText("%200");
        await expectKept(page, at, before);
        // Beyond the last step it stops there, and below the first one too. Each pinch is measured
        // from its own start: the browser rounds the scroll once for each.
        const enlarged = await under(page, at);
        await pinch(fingers, at, 40, 200);
        await expect(level(page)).toHaveText("%400");
        await expectKept(page, at, enlarged);
        await pinch(fingers, at, 200, 20);
        await expect(level(page)).toHaveText("%100");
      }
      const last = await measure(page);
      expect([last.left, last.top]).toEqual([0, 0]);
      expect(last.picture).toEqual(first.picture);
      expect(last.window).toEqual(first.window);
      expect(await scale(page)).toBe(1);
      expect(await sideways(page)).toBe(0);
    }
  });

  for (const [w, h] of [
    [1600, 900],
    [400, 1600],
  ] as const)
    test(`AC28.4: a picture of ${w} × ${h} keeps the place under two fingers and a double tap`, async ({
      page,
    }) => {
      await openPicture(page, 375, drawn(w, h));
      const fingers = await hand(page);
      for (const [x, y] of [
        [0.5, 0.5],
        [0.42, 0.45],
      ] as const) {
        const at = await placeAt(page, x, y);
        const before = await under(page, at);
        // On the picture itself, not on the empty room around it.
        for (const part of [before.x, before.y]) {
          expect(part).toBeGreaterThan(0);
          expect(part).toBeLessThan(1);
        }
        await pinch(fingers, at, 60, 120);
        await expect(level(page)).toHaveText("%200");
        await expectKept(page, at, before);
        await pinch(fingers, at, 200, 20);
        await expect(level(page)).toHaveText("%100");
        await fingers.tap(at);
        await fingers.tap(at);
        await expect(level(page)).toHaveText("%200");
        await expectKept(page, at, before);
        await button(page, "Sığdır").click();
        await expect(level(page)).toHaveText("%100");
      }
      expect(await scale(page)).toBe(1);
      expect(await sideways(page)).toBe(0);
    });

  test("the fingers' distance is rounded to the nearest step", async ({ page }) => {
    await openPicture(page, 375);
    const fingers = await hand(page);
    const at = await placeAt(page, 0.5, 0.5);
    for (const [to, step] of [
      [110, 100],
      [115, 125],
      [136, 125],
      [140, 150],
      [170, 150],
      [180, 200],
      [220, 200],
      [230, 250],
    ] as const) {
      await pinch(fingers, at, 100, to);
      await expect(level(page), `${to} of 100`).toHaveText(`%${step}`);
      if (step > 100) await button(page, "Sığdır").click();
    }
    // It goes on from the step the picture had.
    for (let i = 0; i < 3; i++) await button(page, "Yakınlaştır").click();
    await pinch(fingers, at, 100, 150);
    await expect(level(page)).toHaveText("%300");
    await pinch(fingers, at, 120, 60);
    await expect(level(page)).toHaveText("%150");
  });

  test("the place goes with the two fingers when they move together", async ({ page }) => {
    await openPicture(page, 375);
    const fingers = await hand(page);
    const at = await placeAt(page, 0.5, 0.5);
    await pinch(fingers, at, 40, 120);
    await expect(level(page)).toHaveText("%300");
    const before = await under(page, at);
    await fingers.down(...pair(at, 80));
    for (let i = 1; i <= 6; i++) {
      const now = { x: at.x + i * 10, y: at.y - i * 12 };
      await fingers.move(...pair(now, 80));
      await expectKept(page, now, before);
    }
    await fingers.up();
    await expect(level(page)).toHaveText("%300");
    expect(await scale(page)).toBe(1);
  });

  test("AC28.4: a double tap goes to %200 at its place, and back to %100", async ({ page }) => {
    await openPicture(page, 375);
    const fingers = await hand(page);
    const at = await placeAt(page, 0.3, 0.6);
    const near = { x: at.x + 6, y: at.y - 5 };
    const before = await under(page, near);
    // Nothing is awaited between the two: they are one gesture.
    await fingers.tap(at);
    await fingers.tap(near);
    await expect(level(page)).toHaveText("%200");
    await expectKept(page, near, before);
    // A third tap is the first of a new pair.
    await fingers.tap(at);
    await page.waitForTimeout(400);
    await expect(level(page)).toHaveText("%200");
    await fingers.tap(at);
    await fingers.tap(at);
    await expect(level(page)).toHaveText("%100");
    const last = await measure(page);
    expect([last.left, last.top]).toEqual([0, 0]);

    // From any other step it goes back to the whole picture.
    await page.waitForTimeout(400);
    await button(page, "Yakınlaştır").click();
    await fingers.tap(at);
    await fingers.tap(at);
    await expect(level(page)).toHaveText("%100");
    expect(await scale(page)).toBe(1);
  });

  test("what is not a double tap enlarges nothing", async ({ page }) => {
    await openPicture(page, 375);
    const fingers = await hand(page);
    const at = await placeAt(page, 0.5, 0.5);
    const still = async (what: string) => {
      await page.waitForTimeout(400);
      await expect(level(page), what).toHaveText("%100");
    };
    await fingers.tap(at);
    await page.waitForTimeout(400);
    await fingers.tap(at);
    await still("two slow taps");
    await fingers.tap(at);
    await fingers.tap({ x: at.x + 60, y: at.y });
    await still("two taps apart");
    await fingers.tap(at);
    await fingers.down(at);
    for (let i = 1; i <= 4; i++) await fingers.move({ x: at.x, y: at.y - i * 10 });
    for (let i = 3; i >= 0; i--) await fingers.move({ x: at.x, y: at.y - i * 10 });
    await fingers.up();
    await still("a tap and a finger that went and came back");
    await fingers.down(...pair(at, 60));
    await fingers.up(at);
    await fingers.up();
    await fingers.tap(at);
    await still("two fingers and a tap");
    await fingers.tap(at);
    await fingers.down(...pair(at, 60));
    await fingers.up();
    await fingers.tap(at);
    await still("two fingers between two taps");
  });

  test("from 768 px on the fingers are the browser's, as before", async ({ page }) => {
    await openPicture(page, 375);
    // Safari enlarges the page by itself unless the style says that it may only scroll.
    await expect(windowOf(page)).toHaveCSS("touch-action", "pan-x pan-y");
    await openPicture(page, 768);
    await expect(windowOf(page)).toHaveCSS("touch-action", "auto");
    const fingers = await hand(page);
    const at = await placeAt(page, 0.5, 0.3);
    await fingers.tap(at);
    await fingers.tap(at);
    await page.waitForTimeout(400);
    await expect(level(page)).toHaveText("%100");
    await pinch(fingers, at, 60, 200);
    await expect.poll(() => scale(page)).toBeGreaterThan(1.5);
    await expect(level(page)).toHaveText("%100");
  });

  test("one finger scrolls an enlarged picture by itself", async ({ page }) => {
    await openPicture(page, 375);
    for (let i = 0; i < 3; i++) await button(page, "Yakınlaştır").click();
    const { from, seen } = await swipe(page, 40);
    expect([seen[0]?.left, seen[0]?.top]).toEqual([from.left, from.top]);
    expect(seen.at(-1)?.top).toBeGreaterThan(from.top);
    for (const { top } of seen) expect(top - from.top).toBeLessThanOrEqual(40);
    await expect(level(page)).toHaveText("%200");
  });

  test("elsewhere two fingers still enlarge the page itself", async ({ page }) => {
    // Says that `visualViewport.scale` above could have been something else.
    await page.setViewportSize({ width: 375, height: 700 });
    await openStub(page, KIT);
    await pinch(await hand(page), { x: 180, y: 250 }, 60, 200);
    await expect.poll(() => scale(page)).toBeGreaterThan(1.5);
  });
});

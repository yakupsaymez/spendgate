// Slice 27 (AC27.4, ADR-0028 §5, §14): the picture of an invoice enlarges in seven fixed steps inside
// its own window. The words are spelled out on purpose, not read from the dictionary.
import {
  button,
  drawn,
  FILE_REQUEST,
  fontsReady,
  gate,
  loaded,
  measure,
  openPicture,
  openStub,
  PNG,
  pane,
  picture,
  showLink,
  swipe,
  windowOf,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const STEPS = [100, 125, 150, 200, 250, 300, 400];
const WINDOW_EN =
  "Picture of the invoice. Hold Ctrl or Cmd and turn the wheel to zoom; drag when enlarged.";

const level = (page: Page) => pane(page).locator("[aria-live=polite]");

type Turn = { deltaY: number; deltaMode?: number };

/** Wheel events in one go, before the browser can draw between them; says which were prevented. */
const turn = (page: Page, turns: Turn[], key: "ctrlKey" | "metaKey" | null, at = [0.5, 0.5]) =>
  windowOf(page).evaluate(
    (box, { turns, key, at }) => {
      const b = box.getBoundingClientRect();
      return turns.map((t) => {
        const event = new WheelEvent("wheel", {
          ...t,
          ...(key ? { [key]: true } : {}),
          clientX: b.x + b.width * (at[0] as number),
          clientY: b.y + b.height * (at[1] as number),
          bubbles: true,
          cancelable: true,
        });
        box.dispatchEvent(event);
        return event.defaultPrevented;
      });
    },
    { turns, key, at },
  );

/** Where on the picture (0–1) a place of the window lies. */
const under = async (page: Page, at: [number, number]) => {
  const m = await measure(page);
  return {
    x: (m.window.x + m.window.width * at[0] - m.picture.x) / m.picture.width,
    y: (m.window.y + m.window.height * at[1] - m.picture.y) / m.picture.height,
    width: m.picture.width,
    height: m.picture.height,
  };
};

/** The same place of the picture is under the same place of the window, to a pixel. */
const expectKept = async (
  page: Page,
  at: [number, number],
  before: Awaited<ReturnType<typeof under>>,
) => {
  const after = await under(page, at);
  expect(Math.abs(after.x - before.x) * after.width).toBeLessThanOrEqual(1);
  expect(Math.abs(after.y - before.y) * after.height).toBeLessThanOrEqual(1);
};

test("AC27.4: the tools stand in a row of their own under the title, TR and EN", async ({
  page,
}) => {
  await openPicture(page, 1440);
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat", "−", "+", "Sığdır"]);
  for (const name of ["Uzaklaştır", "Yakınlaştır", "Sığdır"])
    await expect(button(page, name)).toBeVisible();
  await expect(level(page)).toHaveText("%100");
  await expect(windowOf(page)).toHaveAttribute("tabindex", "0");
  await fontsReady(page);
  const title = await pane(page).locator(".sv-ap-pane-title").boundingBox();
  const out = await button(page, "Uzaklaştır").boundingBox();
  expect(out?.y).toBeGreaterThanOrEqual((title?.y ?? 0) + (title?.height ?? 0));
  expect(out?.width).toBe(out?.height);

  await button(page, "Yakınlaştır").click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(level(page)).toHaveText("125%");
  await expect(pane(page).getByRole("button")).toHaveText(["Close", "−", "+", "Fit"]);
  for (const name of ["Zoom out", "Zoom in"])
    await expect(pane(page).getByRole("button", { name, exact: true })).toBeVisible();
  await expect(pane(page).getByRole("region", { name: WINDOW_EN, exact: true })).toBeVisible();
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`ADR-0028 §5: seven steps at ${width} px; the window stays and the page never moves sideways`, async ({
    page,
  }) => {
    await openPicture(page, width);
    const first = await measure(page);
    // `inner` is a whole number of pixels, the picture's width is not.
    const fitted = first.picture.width;
    expect(Math.abs(fitted - Math.min(first.inner, 640))).toBeLessThan(1);
    expect(first.sideways).toBe(0);
    for (const [i, step] of STEPS.entries()) {
      if (i > 0) await button(page, "Yakınlaştır").click();
      await expect(level(page)).toHaveText(`%${step}`);
      const now = await measure(page);
      expect(now.picture.width).toBeCloseTo((fitted * step) / 100, 0);
      expect([now.window.width, now.window.height]).toEqual([
        first.window.width,
        first.window.height,
      ]);
      expect(now.page).toBe(0);
    }
    await button(page, "Sığdır").click();
    await expect(level(page)).toHaveText("%100");
    const last = await measure(page);
    expect([last.left, last.top]).toEqual([0, 0]);
    expect(last.picture).toEqual(first.picture);
  });
}

test("a tool at its end keeps the focus, does nothing and looks disabled", async ({ page }) => {
  await openPicture(page, 1440);
  const looks = (name: string) =>
    button(page, name).evaluate((n) => {
      const s = getComputedStyle(n);
      return [s.color, s.borderTopColor, s.cursor];
    });
  for (const name of ["Uzaklaştır", "Sığdır"]) {
    await expect(button(page, name)).toHaveAttribute("aria-disabled", "true");
    await button(page, name).focus();
    await page.keyboard.press("Enter");
    await expect(level(page)).toHaveText("%100");
    await expect(button(page, name)).toBeFocused();
  }
  const live = await looks("Yakınlaştır");
  const spent = await looks("Uzaklaştır");
  expect(spent).not.toEqual(live);
  // The same as a button the browser itself disables.
  await button(page, "Yakınlaştır").evaluate((n: HTMLButtonElement) => {
    n.disabled = true;
  });
  expect(await looks("Yakınlaştır")).toEqual(spent);
  await button(page, "Yakınlaştır").evaluate((n: HTMLButtonElement) => {
    n.disabled = false;
  });

  await button(page, "Yakınlaştır").focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("Enter");
  await expect(level(page)).toHaveText("%400");
  await expect(button(page, "Yakınlaştır")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Yakınlaştır")).toBeFocused();
  await expect(button(page, "Uzaklaştır")).not.toHaveAttribute("aria-disabled", "true");
});

test("one notch of the wheel with Ctrl or Cmd is one step, at every step and both ways", async ({
  page,
}) => {
  await openPicture(page, 1440);
  const box = (await measure(page)).window;
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  for (const key of ["Control", "Meta"]) {
    await page.keyboard.down(key);
    for (const step of STEPS.slice(1)) {
      await page.mouse.wheel(0, -100);
      await expect(level(page)).toHaveText(`%${step}`);
    }
    for (const step of STEPS.slice(0, -1).reverse()) {
      await page.mouse.wheel(0, 100);
      await expect(level(page)).toHaveText(`%${step}`);
    }
    await page.keyboard.up(key);
  }
  // A mouse that counts lines, not pixels.
  await turn(page, [{ deltaY: -3, deltaMode: 1 }], "ctrlKey");
  await expect(level(page)).toHaveText("%125");
});

test("the wheel alone scrolls as before; with the key the page keeps still at both ends", async ({
  page,
}) => {
  await openPicture(page, 1024);
  expect(await turn(page, [{ deltaY: 100 }], null)).toEqual([false]);
  const box = (await measure(page)).window;
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await measure(page)).top).toBe(120);
  await expect(level(page)).toHaveText("%100");
  expect(await turn(page, [{ deltaY: 100 }], "ctrlKey")).toEqual([true]);
  await expect(level(page)).toHaveText("%100");
  expect((await measure(page)).top).toBe(120);
  expect(await turn(page, Array(8).fill({ deltaY: -100 }), "metaKey")).toEqual(Array(8).fill(true));
  await expect(level(page)).toHaveText("%400");
});

test("the small events of a trackpad add up; a change of direction starts anew", async ({
  page,
}) => {
  await openPicture(page, 1440);
  const small = (deltaY: number, times: number) =>
    turn(
      page,
      Array.from({ length: times }, () => ({ deltaY })),
      "ctrlKey",
    );
  await small(-4, 7);
  await expect(level(page)).toHaveText("%100");
  await small(-4, 1);
  await expect(level(page)).toHaveText("%125");
  // Twenty of them are two steps and a rest, not a leap to the end.
  await small(-4, 20);
  await expect(level(page)).toHaveText("%200");
  await small(4, 7);
  await expect(level(page)).toHaveText("%200");
  await small(-4, 7);
  await expect(level(page)).toHaveText("%200");
  await small(4, 8);
  await expect(level(page)).toHaveText("%150");
});

test("two wheel events before the next drawing are two steps, and the place under the pointer stays", async ({
  page,
}) => {
  for (const width of [1440, 1024]) {
    await openPicture(page, width);
    // Enlarged first, so that the window can scroll as far as the place asks.
    await turn(page, Array(3).fill({ deltaY: -100 }), "ctrlKey");
    await expect(level(page)).toHaveText("%200");
    const at: [number, number] = [0.4, 0.6];
    const before = await under(page, at);
    await turn(page, [{ deltaY: -100 }, { deltaY: -100 }], "ctrlKey", at);
    await expect(level(page)).toHaveText("%300");
    await expectKept(page, at, before);
    await turn(page, [{ deltaY: 100 }], "ctrlKey", at);
    await expect(level(page)).toHaveText("%250");
    await expectKept(page, at, before);
  }
});

test("the buttons keep the middle of the window", async ({ page }) => {
  await openPicture(page, 1440);
  const middle: [number, number] = [0.5, 0.5];
  const before = await under(page, middle);
  for (const _ of STEPS.slice(1)) await button(page, "Yakınlaştır").click();
  await expect(level(page)).toHaveText("%400");
  // Six steps, each rounded to a pixel by the browser.
  const after = await under(page, middle);
  expect(Math.abs(after.x - before.x) * after.width).toBeLessThanOrEqual(6);
  expect(Math.abs(after.y - before.y) * after.height).toBeLessThanOrEqual(6);
});

test("the left button of the mouse drags an enlarged picture, also outside its window", async ({
  page,
}) => {
  await openPicture(page, 1440, drawn(1240, 4000));
  const image = pane(page).locator("img");
  await expect(image).toHaveAttribute("draggable", "false");
  const box = (await measure(page)).window;
  const [x, y] = [box.x + 200, box.y + 300];
  const drag = async (which: "left" | "right") => {
    const from = await measure(page);
    await page.mouse.move(x, y);
    await page.mouse.down({ button: which });
    await page.mouse.move(x - 40, y - 60);
    const inside = await measure(page);
    await page.mouse.move(box.x - 20, y - 60);
    const outside = await measure(page);
    await page.mouse.up({ button: which });
    await page.mouse.move(x, y);
    const released = await measure(page);
    return [inside, outside, released].map((m) => [m.left - from.left, m.top - from.top]);
  };
  const still = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  // At 100 % there is nothing to drag, although a long picture scrolls.
  expect(await drag("left")).toEqual(still);
  for (let i = 0; i < 3; i++) await button(page, "Yakınlaştır").click();
  await expect(image).toHaveCSS("cursor", "grab");
  expect(await drag("left")).toEqual([
    [40, 60],
    [220, 60],
    [220, 60],
  ]);
  expect(await drag("right")).toEqual(still);
  await button(page, "Sığdır").click();
  await expect(image).not.toHaveCSS("cursor", "grab");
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

test("without the file there are no tools; the next try starts at 100 %", async ({ page }) => {
  await openPicture(page, 1440);
  await button(page, "Yakınlaştır").click();
  await expect(level(page)).toHaveText("%125");
  await button(page, "Kapat").click();
  await showLink(page).click();
  await expect(level(page)).toHaveText("%100");

  for (const place of ["Yakınlaştır", "window", "Onayla"]) {
    const answer = gate();
    await page.unroute(FILE_REQUEST);
    await page.route(FILE_REQUEST, async (route) => {
      await answer.opened;
      await route.fulfill({ status: 500, body: "" });
    });
    await openStub(page, PNG);
    // The tools are there while the picture is on its way.
    if (place === "Yakınlaştır") await button(page, place).click();
    const focused = place === "window" ? windowOf(page) : button(page, place);
    await focused.focus();
    answer.open();
    await expect(pane(page).getByRole("alert")).toHaveText("Fatura alınamadı.");
    await expect(pane(page).getByRole("button")).toHaveText(["Kapat", "Yeniden dene"]);
    await expect(windowOf(page)).toHaveCount(0);
    // The focus moves only when it stood on what has gone.
    await expect(place === "Onayla" ? focused : pane(page)).toBeFocused();
  }
  await page.unroute(FILE_REQUEST);
  await page.route(FILE_REQUEST, picture);
  await pane(page).getByRole("button", { name: "Yeniden dene" }).click();
  await loaded(page);
  await expect(level(page)).toHaveText("%100");
});

// Fingers on the picture of an invoice (AC27.4): the browser scrolls it by itself.
import { button, openPicture, swipe, windowOf } from "./support/approval-view";
import { expect, test } from "./support/test";

const STEPS = [100, 125, 150, 200, 250, 300, 400];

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

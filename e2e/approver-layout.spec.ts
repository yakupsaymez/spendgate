// Slice 27: what the Savak pages paint and measure. The approver's own boxes join in the page's
// commit; the ground behind the page (#179, AC27.14) is here first, because Giriş has it already.
import { E2E_OPERATOR } from "../playwright.config";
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

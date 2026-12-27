// Slice 27 (AC27.9, K3, C-10; BHY 11): the approval window ends while the page is open. What moves on
// the page then is measured in approver-layout.spec.ts.
import {
  button,
  confirm,
  DECISION_REQUEST,
  EXPIRED,
  gate,
  heading,
  KIT,
  NO_ANSWER,
  NOW,
  openStub,
  recorded,
  refused,
  region,
  says,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
  await openStub(page, KIT, "own");
});

const endWindow = (page: Page) => page.clock.fastForward("05:13:00");

/** The question is gone, both buttons are closed and the sentence stands in the role's place. */
async function expectClosed(page: Page) {
  await expect(says(page, EXPIRED)).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  for (const name of ["Onayla", "Reddet"]) await expect(button(page, name)).toBeDisabled();
}

test("AC27.9, K3 (BHY 11): the window ends while the question is open; its focus goes to the sentence", async ({
  page,
}) => {
  await expect(region(page)).toContainText(/5 sa 1[12] dk kaldı/);
  await button(page, "Onayla").click();
  await expect(button(page, "Vazgeç")).toBeFocused();

  await endWindow(page);
  await expectClosed(page);
  await expect(says(page, EXPIRED)).toBeFocused();
  await expect(region(page).getByText("Rolünüz: asıl onaycı.")).toHaveCount(0);
  await expect(region(page).getByText(/dk kaldı$/)).toBeHidden();
});

test("a focus outside the question stays where it is when the window ends", async ({ page }) => {
  const language = page.getByRole("button", { name: "Türkçe" });
  await button(page, "Onayla").click();
  await language.focus();
  await endWindow(page);
  await expectClosed(page);
  await expect(language).toBeFocused();
});

test("without an open question the end of the window takes no focus", async ({ page }) => {
  await endWindow(page);
  await expectClosed(page);
  await expect(page.locator("body")).toBeFocused();
});

for (const [answer, title] of [
  [recorded("POSTED"), "Karar kaydedildi"],
  [refused(410, "TOKEN_GONE"), "Link geçersiz"],
] as const) {
  test(`K3: the window ends while the decision is on its way; the answer decides: ${title}`, async ({
    page,
  }) => {
    const held = gate();
    await page.route(DECISION_REQUEST, async (route) => {
      await held.opened;
      await answer(route);
    });
    await button(page, "Onayla").click();
    await button(page, "Onayla").click();
    await expect(confirm(page).getByRole("status")).toHaveText("Karar gönderiliyor…");
    await endWindow(page);
    await expect(confirm(page)).toBeVisible();
    await expect(says(page, EXPIRED)).toHaveCount(0);
    held.open();
    await expect(heading(page, title)).toBeVisible();
  });
}

/** A decision that got no answer and a window that ended, in either order. */
const unanswered = {
  "the window ends first": async (page: Page) => {
    const held = gate();
    await page.route(DECISION_REQUEST, async (route) => {
      await held.opened;
      await route.abort();
    });
    await button(page, "Onayla").click();
    await button(page, "Onayla").click();
    await expect(confirm(page).getByRole("status")).toHaveText("Karar gönderiliyor…");
    await endWindow(page);
    held.open();
  },
  "the answer is missed first": async (page: Page) => {
    // A proxy's own 502 is no answer either.
    await page.route(DECISION_REQUEST, (route) => route.fulfill({ status: 502, body: "bad" }));
    await button(page, "Onayla").click();
    await button(page, "Onayla").click();
    await expect(says(page, NO_ANSWER)).toBeVisible();
    await endWindow(page);
  },
};

for (const [order, reach] of Object.entries(unanswered)) {
  test(`C-10: no answer and an ended window keep the question open: ${order}`, async ({ page }) => {
    await reach(page);
    await expect(says(page, NO_ANSWER)).toBeVisible();
    // The countdown is gone: the page knows that the window has ended.
    await expect(region(page).getByText(/dk kaldı$/)).toBeHidden();
    await expect(says(page, EXPIRED)).toHaveCount(0);
    for (const name of ["Onayla", "Vazgeç"]) await expect(button(page, name)).toBeEnabled();
    await expect(button(page, "Onayla")).toBeFocused();

    // The server alone says how it ended.
    await page.unroute(DECISION_REQUEST);
    await page.route(DECISION_REQUEST, recorded("POSTED"));
    await button(page, "Onayla").click();
    await expect(heading(page, "Karar kaydedildi")).toBeFocused();
  });
}

for (const leave of ["Vazgeç", "Escape", "429"]) {
  test(`C-10: after no answer the ended window closes the question on ${leave}`, async ({
    page,
  }) => {
    await unanswered["the answer is missed first"](page);
    await expect(confirm(page)).toBeVisible();
    if (leave === "Escape") await page.keyboard.press("Escape");
    else if (leave === "Vazgeç") await button(page, "Vazgeç").click();
    else {
      await page.unroute(DECISION_REQUEST);
      await page.route(DECISION_REQUEST, refused(429, "RATE_LIMITED"));
      await button(page, "Onayla").click();
    }
    await expectClosed(page);
    await expect(says(page, EXPIRED)).toBeFocused();
  });
}

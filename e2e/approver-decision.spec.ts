// Slice 27 (AC27.7–AC27.10, AC27.12, K3, K4; BHY 1–11): opening the link and the decision asked in
// place; the receipts are in approver-receipt.spec.ts. The words are spelled out here on purpose,
// not read from the dictionary, so a changed sentence fails this spec.
import { E2E_OPERATOR } from "../playwright.config";
import {
  button,
  DECISION_REQUEST,
  heading,
  KIT,
  LINK,
  NOW,
  openStub,
  recorded,
  refused,
  region,
  VIEW_REQUEST,
} from "./support/approval-view";
import { expirePendingApproval, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, type Route, test } from "./support/test";
import {
  decide,
  login,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

const NO_ANSWER = "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin.";
const TOO_MANY = "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.";
const EXPIRED = "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin.";
const GONE = [
  "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş.",
  "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun.",
];

const confirm = (page: Page) => page.getByRole("alertdialog");
const says = (page: Page, text: string) =>
  region(page).getByRole("alert").filter({ hasText: text });

async function expectGone(page: Page) {
  await expect(heading(page, "Link geçersiz")).toBeVisible();
  await expect(region(page).locator("p")).toHaveText(GONE);
  await expect(region(page).getByRole("button")).toHaveCount(0);
}

/** A request held until the test lets it go. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

test("BHY 1: the page says the invoice is loading, then shows it", async ({ page }) => {
  const held = gate();
  await page.route(VIEW_REQUEST, async (route) => {
    await held.opened;
    await route.fulfill({ json: KIT });
  });
  await page.goto(LINK);
  await expect(region(page).getByRole("status")).toHaveText("Fatura yükleniyor…");
  held.open();
  await expect(heading(page, KIT.supplierName ?? "")).toBeVisible();
});

test("K4 (BHY 2, 3): 500, no connection and 429 while opening each offer one more try", async ({
  page,
}) => {
  let answer: (route: Route) => Promise<void> = (route) => route.fulfill({ status: 500, body: "" });
  await page.route(VIEW_REQUEST, (route) => answer(route));
  await page.goto(LINK);
  const retry = button(page, "Yeniden dene");
  await expect(says(page, "Fatura alınamadı.")).toBeVisible();

  // The button leaves the page while the server is asked, and gets its focus back with the error.
  const held = gate();
  answer = async (route) => {
    await held.opened;
    await route.abort();
  };
  await retry.click();
  await expect(region(page).getByRole("status")).toHaveText("Fatura yükleniyor…");
  held.open();
  await expect(says(page, "Fatura alınamadı.")).toBeVisible();
  await expect(retry).toBeFocused();

  answer = refused(429, "RATE_LIMITED");
  await retry.click();
  await expect(says(page, TOO_MANY)).toBeVisible();

  answer = (route) => route.fulfill({ json: KIT });
  await retry.click();
  await expect(heading(page, KIT.supplierName ?? "")).toBeVisible();
});

test("AC27.10: a renewed, a decided and an expired link say the same; an unknown one is another page", async ({
  page,
  browser,
}) => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const renewed = await submitForApproval(page);
  const again = sheet(page).getByRole("button", { name: `${tr.common.actions.resend.label}…` });
  await again.click();
  await page
    .getByRole("dialog", { name: tr.desk.resendDialog.title })
    .getByRole("button", { name: tr.common.actions.resend.label, exact: true })
    .click();
  const field = page.getByRole("textbox", { name: tr.desk.band.linkLabel });
  await expect(field).toBeVisible();
  const decided = await field.inputValue();
  expect(decided).not.toBe(renewed);

  const approver = await (await browser.newContext()).newPage();
  await approver.goto(renewed);
  await expectGone(approver);
  await approver.goto(decided);
  await decide(approver, "reject");
  await approver.reload();
  await expectGone(approver);

  await page.goto("/");
  await upload(page, "fatura-tutarli.pdf");
  const expired = await submitForApproval(page);
  await expirePendingApproval(openedDocumentId(page));
  await approver.goto(expired);
  await expectGone(approver);
  await approver.getByRole("button", { name: "English" }).click();
  const english = approver.getByRole("region", { name: "Invoice approval" });
  await expect(english.getByRole("heading", { name: "Link no longer valid" })).toBeVisible();
  await expect(english.locator("p")).toHaveText([
    "The link was replaced, the invoice was decided, or its approval window ended.",
    "Try the link in the latest email; if that fails, ask the operator.",
  ]);
  await approver.getByRole("button", { name: "Türkçe" }).click();

  // 404 for a token nobody has, 400 for one that cannot be a token.
  for (const token of ["y".repeat(43), "not-a-real-token"]) {
    await approver.goto(`/approve/${token}`);
    await expect(heading(approver, "Link bulunamadı")).toBeVisible();
    await expect(region(approver).locator("p")).toHaveText([
      "Link eksik ya da bozuk.",
      "E-postadaki linki eksiksiz açın.",
    ]);
  }
  await approver.context().close();
});

test("AC27.12: the question opens in place on Vazgeç; Esc and Vazgeç give the focus back", async ({
  page,
}) => {
  await openStub(page, KIT);
  await expect(region(page)).toContainText("Rolünüz: asıl onaycı.");
  for (const [name, question, sentence] of [
    [
      "Onayla",
      "Fatura onaylansın mı?",
      "Onaylarsanız 143.560,45 ₺ deftere işlenir. İlk karar kesindir.",
    ],
    ["Reddet", "Fatura reddedilsin mi?", "Reddederseniz tutar bütçeye geri döner. Geri alınamaz."],
  ] as const) {
    for (const leave of ["Escape", "Vazgeç"]) {
      await button(page, name).click();
      const asked = page.getByRole("alertdialog", { name: question });
      await expect(asked.locator("p").first()).toHaveText(sentence);
      await expect(asked.getByRole("button")).toHaveText([name, "Vazgeç"]);
      await expect(button(page, "Vazgeç")).toBeFocused();
      if (leave === "Escape") await page.keyboard.press("Escape");
      else await button(page, "Vazgeç").click();
      await expect(confirm(page)).toHaveCount(0);
      await expect(button(page, name)).toBeFocused();
    }
  }
  await expect(page.locator("dialog")).toHaveCount(0);
});

test("AC27.12 (BHY 8): while the decision is on its way nothing can stop or repeat it", async ({
  page,
}) => {
  await openStub(page, KIT);
  const held = gate();
  let sent = 0;
  await page.route(DECISION_REQUEST, async (route) => {
    sent += 1;
    await held.opened;
    await recorded("POSTED")(route);
  });
  await button(page, "Onayla").click();
  await button(page, "Onayla").click();
  await expect(confirm(page).getByRole("status")).toHaveText("Karar gönderiliyor…");
  for (const name of ["Onayla", "Vazgeç"]) await expect(button(page, name)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(confirm(page)).toBeVisible();
  held.open();
  await expect(heading(page, "Karar kaydedildi")).toBeFocused();
  expect(sent).toBe(1);
});

test("AC27.7, AC27.8 (BHY 9, 10): a cut answer and 429 keep the question open", async ({
  page,
  context,
}) => {
  await openStub(page, KIT);
  await button(page, "Onayla").click();

  // No network at all: the request fails at once instead of waiting for the line to come back.
  await context.setOffline(true);
  await button(page, "Onayla").click();
  await expect(says(page, NO_ANSWER)).toBeVisible();
  await expect(button(page, "Onayla")).toBeFocused();
  await expect(button(page, "Vazgeç")).toBeEnabled();
  await context.setOffline(false);

  await page.route(DECISION_REQUEST, refused(429, "RATE_LIMITED"));
  await button(page, "Onayla").click();
  await expect(says(page, TOO_MANY)).toBeVisible();
  await expect(says(page, NO_ANSWER)).toHaveCount(0);

  // An answer that is no answer (a proxy's 502) may have been recorded as well.
  await page.unroute(DECISION_REQUEST);
  await page.route(DECISION_REQUEST, (route) => route.fulfill({ status: 502, body: "bad" }));
  await button(page, "Onayla").click();
  await expect(says(page, NO_ANSWER)).toBeVisible();

  // The language changes the words, not the state.
  await page.getByRole("button", { name: "English" }).click();
  const english = page.getByRole("alertdialog", { name: "Approve this invoice?" });
  await expect(english.getByRole("alert")).toHaveText(
    "No answer from the server; your decision may have been recorded. Try again.",
  );
  await page.getByRole("button", { name: "Türkçe" }).click();

  // Asked again, the question is clean.
  await button(page, "Vazgeç").click();
  await button(page, "Reddet").click();
  await expect(confirm(page).getByRole("alert")).toHaveCount(0);
});

test("the second try after a recorded decision lands on the dead link's page, 404 on the other", async ({
  page,
}) => {
  for (const [status, error, title] of [
    [410, "TOKEN_GONE", "Link geçersiz"],
    [404, "NOT_FOUND", "Link bulunamadı"],
  ] as const) {
    await openStub(page, KIT);
    await page.route(DECISION_REQUEST, (route) => route.abort(), { times: 1 });
    await button(page, "Reddet").click();
    await button(page, "Reddet").click();
    await expect(says(page, NO_ANSWER)).toBeVisible();
    await page.route(DECISION_REQUEST, refused(status, error), { times: 1 });
    await button(page, "Reddet").click();
    await expect(heading(page, title)).toBeFocused();
    await expect(confirm(page)).toHaveCount(0);
  }
});

test("AC27.9, K3 (BHY 11): the window ends while the question is open", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await openStub(page, KIT, "own");
  await expect(region(page)).toContainText(/5 sa 1[12] dk kaldı/);
  await button(page, "Onayla").click();
  await expect(confirm(page)).toBeVisible();

  await page.clock.fastForward("05:13:00");
  await expect(confirm(page)).toHaveCount(0);
  await expect(says(page, EXPIRED)).toBeVisible();
  for (const name of ["Onayla", "Reddet"]) await expect(button(page, name)).toBeDisabled();
  await expect(region(page).getByText("Rolünüz: asıl onaycı.")).toHaveCount(0);
  await expect(region(page).getByText(/dk kaldı$/)).toBeHidden();
});

for (const [answer, title] of [
  [recorded("POSTED"), "Karar kaydedildi"],
  [refused(410, "TOKEN_GONE"), "Link geçersiz"],
] as const) {
  test(`K3: the window ends while the decision is on its way; the answer decides: ${title}`, async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await openStub(page, KIT, "own");
    const held = gate();
    await page.route(DECISION_REQUEST, async (route) => {
      await held.opened;
      await answer(route);
    });
    await button(page, "Onayla").click();
    await button(page, "Onayla").click();
    await expect(confirm(page).getByRole("status")).toHaveText("Karar gönderiliyor…");
    await page.clock.fastForward("05:13:00");
    await expect(confirm(page)).toBeVisible();
    await expect(says(page, EXPIRED)).toHaveCount(0);
    held.open();
    await expect(heading(page, title)).toBeVisible();
  });
}

test("coming back to the window or the network asks the server nothing: the page stays", async ({
  page,
}) => {
  await openStub(page, KIT);
  let asked = 0;
  // What the server says once the decision is in: the link is dead.
  await page.route(VIEW_REQUEST, async (route) => {
    asked += 1;
    await refused(410, "TOKEN_GONE")(route);
  });
  const comeBack = async () => {
    await page.evaluate(() => {
      for (const name of ["offline", "online", "focus", "visibilitychange"])
        window.dispatchEvent(new Event(name));
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
    await page.waitForTimeout(300);
  };
  await button(page, "Onayla").click();
  await comeBack();
  await expect(confirm(page)).toBeVisible();

  await page.route(DECISION_REQUEST, recorded("POSTED"));
  await button(page, "Onayla").click();
  await expect(heading(page, "Karar kaydedildi")).toBeVisible();
  await comeBack();
  await expect(heading(page, "Karar kaydedildi")).toBeVisible();
  expect(asked).toBe(0);
});

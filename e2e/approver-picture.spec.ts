// Slice 28 (AC28.3, AC28.4): the picture of an invoice in the approver's viewer: fitted on the phone,
// on its way, and with a link that has gone. The fingers are in approver-touch. The words are spelled
// out here on purpose, not read from the dictionary.
import {
  button,
  drawn,
  FILE_REQUEST,
  gate,
  measure,
  openPicture,
  openStub,
  PNG,
  pane,
  picture,
  refused,
  showLink,
  shown,
  VIEW_REQUEST,
  windowOf,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const GONE = [
  "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş.",
  "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun.",
];

for (const width of [320, 375, 767])
  test(`AC28.4: at ${width} px %100 is the whole picture, 640 px wide at most, in the middle`, async ({
    page,
  }) => {
    for (const [w, h] of [
      [1240, 1754],
      [1600, 900],
      [400, 1600],
      [200, 150],
    ] as const) {
      await openPicture(page, width, drawn(w, h));
      const m = await measure(page);
      const whole = await shown(page);
      const name = `${w} × ${h}`;
      expect([m.sideways, m.down], name).toEqual([0, 0]);
      expect(whole.width / whole.height, name).toBeCloseTo(w / h, 2);
      // The room inside the window's padding, the same on its four sides.
      const pad = (m.window.width - m.inner) / 2;
      const room = { width: Math.min(m.inner, 640), height: m.window.height - 2 * pad - 1 };
      expect(whole.width, name).toBeLessThanOrEqual(room.width + 0.5);
      expect(whole.height, name).toBeLessThanOrEqual(room.height + 1);
      // As large as the room lets it be, also when the file is smaller.
      const full = Math.max(whole.width / room.width, whole.height / room.height);
      expect(full, name).toBeGreaterThan(0.99);
      const middle = [whole.x + whole.width / 2, whole.y + whole.height / 2];
      expect(middle[0], name).toBeCloseTo(m.window.x + m.window.width / 2, 0);
      expect(Math.abs((middle[1] ?? 0) - m.window.y - m.window.height / 2), name).toBeLessThan(1.5);
    }
  });

/** Holds the file until the test lets it go, and counts how often it was asked for. */
async function heldFile(page: Page, answer: Parameters<Page["route"]>[1]) {
  const held = gate();
  const asked: string[] = [];
  await page.route(FILE_REQUEST, async (route, request) => {
    asked.push(request.url());
    await held.opened;
    await answer(route, request);
  });
  return { asked, open: held.open };
}

/** From now on the opening request is answered by `answer`, and counted. */
async function countViews(page: Page, answer: Parameters<Page["route"]>[1]) {
  const asked: string[] = [];
  await page.unroute(VIEW_REQUEST);
  await page.route(VIEW_REQUEST, async (route, request) => {
    asked.push(request.url());
    await answer(route, request);
  });
  return asked;
}

test("on the phone the viewer says that the picture is on its way, and has no tools yet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const file = await heldFile(page, picture);
  await openStub(page, PNG);
  await showLink(page).click();
  const status = pane(page).getByRole("status");
  await expect(status).toHaveText("Fatura yükleniyor…");
  await expect(pane(page)).toBeFocused();
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat"]);
  await expect(windowOf(page)).toHaveCount(0);
  // Under the viewer's title, 16 px in from the side as the board has it.
  const title = await pane(page).locator(".sv-ap-pane-title").boundingBox();
  const place = await status.boundingBox();
  expect([place?.x, place?.y]).toEqual([0, (title?.y ?? 0) + (title?.height ?? 0)]);
  await expect(status).toHaveCSS("padding", "16px");

  file.open();
  await expect(windowOf(page)).toBeVisible();
  await expect(status).toHaveCount(0);
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat", "−", "+", "Sığdır"]);
  expect(file.asked).toHaveLength(1);
});

test("from 768 px on the tools stand while the picture is on its way, without a word", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const file = await heldFile(page, picture);
  await openStub(page, PNG);
  await showLink(page).click();
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat", "−", "+", "Sığdır"]);
  await expect(windowOf(page)).toBeVisible();
  await expect(pane(page).getByRole("status")).toHaveCount(0);
  file.open();
});

for (const width of [375, 1440])
  test(`AC28.3: at ${width} px a link that has gone is said in the viewer, asked for once`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const file = await heldFile(page, refused(410, "TOKEN_GONE"));
    await openStub(page, PNG);
    if (width < 1200) await showLink(page).click();
    await expect.poll(() => file.asked.length).toBe(1);
    if (width >= 1200) await windowOf(page).focus();
    const answer = gate();
    const views = await countViews(page, async (route) => {
      await answer.opened;
      await refused(410, "TOKEN_GONE")(route);
    });
    file.open();
    await expect.poll(() => views.length).toBe(1);
    // Until the server has answered, nothing says that another try would help.
    await expect(pane(page).getByRole("alert")).toHaveCount(0);
    await expect(button(page, "Yeniden dene")).toHaveCount(0);
    answer.open();

    const said = pane(page).getByRole("alert");
    const title = said.getByRole("heading", { level: 3 });
    await expect(title).toHaveText("Link geçersiz");
    await expect(title).toHaveCSS("font-size", width < 768 ? "22px" : "19px");
    await expect(said.locator("p")).toHaveText(GONE);
    await expect(pane(page).getByRole("button")).toHaveText(["Kapat"]);
    await expect(pane(page).locator("img")).toHaveCount(0);
    await expect(pane(page)).toBeFocused();
    await page.waitForTimeout(500);
    expect([views.length, file.asked.length]).toEqual([1, 1]);

    // Kapat goes back to the decision; opened again the viewer knows it and asks nothing.
    await button(page, "Kapat").click();
    await expect(pane(page)).toHaveCount(0);
    await expect(button(page, "Onayla")).toBeEnabled();
    await expect(showLink(page)).toBeFocused();
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("button", { name: "Show invoice" }).click();
    await expect(said.getByRole("heading", { level: 3 })).toHaveText("Link no longer valid");
    await page.waitForTimeout(300);
    expect([views.length, file.asked.length]).toEqual([1, 1]);
  });

test("a link that is not there has its own words in the viewer, and no other try", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route(FILE_REQUEST, refused(404, "NOT_FOUND"));
  await openStub(page, PNG);
  const views = await countViews(page, refused(404, "NOT_FOUND"));
  await showLink(page).click();
  const said = pane(page).getByRole("alert");
  await expect(said.getByRole("heading", { level: 3 })).toHaveText("Link bulunamadı");
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat"]);
  await page.waitForTimeout(300);
  expect(views).toHaveLength(1);
});

test("a picture that fails while the link is good offers one more try and asks once each time", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route(FILE_REQUEST, refused(500, "INTERNAL"));
  await openStub(page, PNG);
  const alert = pane(page).getByRole("alert");
  let views = await countViews(page, (route) => route.fulfill({ json: PNG }));
  await showLink(page).click();
  await expect(alert).toHaveText("Fatura alınamadı.");
  await page.waitForTimeout(300);
  expect(views).toHaveLength(1);

  // No answer about the link says nothing against it.
  views = await countViews(page, (route) => route.abort());
  await button(page, "Yeniden dene").click();
  await expect(alert).toHaveText("Fatura alınamadı.");
  await page.waitForTimeout(300);
  expect(views).toHaveLength(1);

  // The next try finds it gone.
  views = await countViews(page, refused(410, "TOKEN_GONE"));
  await button(page, "Yeniden dene").click();
  await expect(alert.getByRole("heading", { level: 3 })).toHaveText("Link geçersiz");
  await expect(button(page, "Yeniden dene")).toHaveCount(0);
  expect(views).toHaveLength(1);
});

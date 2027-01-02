/** Slice 29: sizes and widths of what the Desk is touched by, and its English forms. */
import { E2E_OPERATOR } from "../playwright.config";
import { formatMinor, shortPercent } from "../src/client/format/money";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { DeskRow } from "../src/contracts/desk";
import { insertFilelessDocument, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  accountButton,
  asked,
  backToDesk,
  deskRow,
  freshPdf,
  list,
  login,
  openedDocumentId,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

const en = DICTIONARIES.en;

test.beforeEach(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

const netOf = async (page: Page, id: string) => {
  const rows = (await (await page.request.get("/desk")).json()) as DeskRow[];
  return rows.find((r) => r.id === id)?.netMinor ?? 0;
};

/** One posted document and one that passed the gate, its file kept to be sent again. */
async function seed(page: Page) {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const posted = openedDocumentId(page);
  const submitted = await page.request.post(`/documents/${posted}/submit`);
  const { approvalLink } = (await submitted.json()) as { approvalLink: string };
  const token = new URL(approvalLink, page.url()).pathname.split("/").at(-1);
  expect((await page.request.post(`/approvals/${token}/approve`)).status()).toBe(200);
  await backToDesk(page);
  const file = freshPdf("fatura-onay.pdf");
  await upload(page, file.name, "Operations", file);
  return { posted, ready: openedDocumentId(page), file };
}

const sidewaysScroll = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ...[...document.querySelectorAll(".sv-desk")].map((n) => n.scrollWidth - n.clientWidth),
    ),
  );

type Box = { name: string; x: number; y: number; w: number; h: number };

/** Every visible thing to press under the roots; today's upload form is Slice 31's. */
const boxesOf = (page: Page, roots: string) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)].flatMap((root) =>
        [...root.querySelectorAll<HTMLElement>("button, a[href], input, select")]
          .filter((n) => n.checkVisibility() && !n.closest("#up-pop"))
          .map((n): Box => {
            const r = n.getBoundingClientRect();
            const name = n.textContent || n.getAttribute("aria-label") || n.tagName;
            return { name: name.trim().slice(0, 40), x: r.x, y: r.y, w: r.width, h: r.height };
          }),
      ),
    roots,
  );

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

/**
 * One state of the screen: no sideways scroll, the buttons in the height of §6.3, and under 1200
 * everything to press at least 40 px with no two lying on each other.
 */
async function measure(page: Page, width: number, at: string, roots = ".sv-top, .sv-desk") {
  expect(await sidewaysScroll(page), `${at}: sideways scroll`).toBeLessThanOrEqual(0);
  const buttons = await page
    .locator(".sv-btn:visible")
    .evaluateAll((nodes) =>
      nodes.map((n) => `${n.textContent} ${Math.round(n.getBoundingClientRect().height)}`),
    );
  const height = width >= 1200 ? 34 : 40;
  for (const button of buttons) expect(button, at).toMatch(new RegExp(` ${height}$`));
  if (width >= 1200) return;
  const boxes = await boxesOf(page, roots);
  expect(boxes.length, at).toBeGreaterThan(0);
  for (const [i, box] of boxes.entries()) {
    expect(Math.min(box.w, box.h), `${at}: ${box.name}`).toBeGreaterThanOrEqual(39.5);
    for (const other of boxes.slice(i + 1)) {
      expect(overlap(box, other), `${at}: ${box.name} / ${other.name}`).toBe(false);
    }
  }
}

for (const width of [768, 1024, 1440]) {
  test(`AC29.16: what is pressed on the Desk is sized for ${width} px`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { posted, ready, file } = await seed(page);
    await insertFilelessDocument("dosyasiz.pdf");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?doc=${ready}`);
    await expect(deskRow(page, ready)).toHaveAttribute("aria-expanded", "true");
    await measure(page, width, "open row");
    const find = page.getByRole("button", { name: new RegExp(`^${tr.desk.strip.find}`) });
    const findHeight = (await find.boundingBox())?.height;
    expect(findHeight).toBe(width >= 1200 ? 34 : 40);

    const periods = page.getByRole("banner").getByRole("button", { name: tr.desk.periods.label });
    await periods.click();
    await measure(page, width, "period menu", ".sv-menu-list");
    await page.getByRole("button", { name: "Kasım 2026" }).click();
    await expect(list(page).getByRole("button", { name: tr.desk.periods.all })).toBeVisible();
    await measure(page, width, "undated line");
    await list(page).getByRole("button", { name: tr.desk.periods.all }).click();

    await accountButton(page).click();
    await measure(page, width, "account menu", ".sv-menu-list");
    await page.keyboard.press("Escape");

    // The posted row's document does not come: its own "Yeniden dene", an ink button.
    await page.route(`**/documents/${posted}`, (route) => route.abort());
    await deskRow(page, posted).click();
    const retry = list(page).getByRole("button", { name: tr.desk.detail.retry });
    await expect(retry).toBeVisible({ timeout: 15_000 });
    await expect(retry).not.toHaveClass(/sv-btn--light/);
    await measure(page, width, "detail not loaded");
    await page.unroute(`**/documents/${posted}`);
    // The ready document's group shut with its row: the address opens both again.
    await page.goto(`/?doc=${ready}`);
    await expect(deskRow(page, ready)).toHaveAttribute("aria-expanded", "true");

    await list(page).getByRole("button", { name: tr.common.actions.openUpload.label }).click();
    const form = page.getByRole("form", { name: tr.documents.upload.title });
    await form.getByLabel(tr.documents.upload.file).setInputFiles(file);
    await form.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
    const existing = form.getByRole("link", { name: tr.documents.upload.openExisting });
    await expect(existing).toBeVisible();
    if (width < 1200) {
      expect((await existing.boundingBox())?.height).toBeGreaterThanOrEqual(40);
    }
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);

    await list(page).getByRole("button", { name: tr.desk.ask.submit.open }).click();
    const question = asked(page, "submit");
    await measure(page, width, "question");
    await context.setOffline(true);
    await question.getByRole("button", { name: tr.desk.ask.submit.ok, exact: true }).click();
    await expect(question.getByRole("button", { name: tr.desk.ask.refresh })).toBeVisible();
    await expect(page.getByRole("button", { name: tr.desk.states.retry })).toBeVisible();
    await measure(page, width, "no answer, connection lost");
    await question.getByRole("button", { name: tr.common.actions.cancel.label }).click();
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: tr.desk.states.retry })).toHaveCount(0);

    await list(page).getByRole("button", { name: tr.desk.ask.submit.open }).click();
    await question.getByRole("button", { name: tr.desk.ask.submit.ok, exact: true }).click();
    const links = page.getByRole("region", { name: tr.desk.band.submitted });
    await expect(links).toBeVisible();
    await measure(page, width, "link");
  });
}

test("the department and invoice no stand once: in the row, or in the narrow column's detail", async ({
  page,
}) => {
  const { posted, ready } = await seed(page);
  const where = (id: string) => ({
    row: deskRow(page, id).locator(".sv-row-mid"),
    detail: list(page)
      .getByRole("listitem")
      .filter({ has: deskRow(page, id) })
      .locator(".sv-facts-where"),
  });
  for (const [width, id, inRow] of [
    [1440, ready, true],
    [1440, posted, false],
    [1024, ready, true],
    [1024, posted, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?doc=${id}`);
    await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
    const at = `${width} ${id === ready ? "Sizde" : "Kapandı"}`;
    await expect(where(id).row, at).toBeVisible({ visible: inRow });
    await expect(where(id).detail, at).toBeVisible({ visible: !inRow });
  }
});

test("below 768 the Desk still works: no sideways scroll, the row, submit and the link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { ready } = await seed(page);
  await backToDesk(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const fits = async () => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await expect(deskRow(page, ready)).toBeVisible();
  await fits();
  if ((await deskRow(page, ready).getAttribute("aria-expanded")) !== "true") {
    await deskRow(page, ready).click();
  }
  await expect(deskRow(page, ready)).toHaveAttribute("aria-expanded", "true");
  await fits();
  await list(page).getByRole("button", { name: tr.desk.ask.submit.open }).click();
  await fits();
  await asked(page, "submit")
    .getByRole("button", { name: tr.desk.ask.submit.ok, exact: true })
    .click();
  const links = page.getByRole("region", { name: tr.desk.band.submitted });
  await expect(links).toBeVisible();
  await fits();
  await links.getByRole("button", { name: tr.common.actions.copyLink.label }).click();
  await links.getByRole("button", { name: tr.common.actions.close.label }).click();
  await expect(links).toHaveCount(0);
  await fits();
});

/** A menu that leaves the window to the left adds no sideways scroll, so its edges are measured. */
test("below 768 the period and account menus open inside the window", async ({ page }) => {
  await seed(page);
  await backToDesk(page);
  for (const lang of ["tr", "en"] as const) {
    // The language is chosen on the wide screen; the menus are measured on the narrow ones.
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchLanguage(page, lang);
    for (const width of [375, 402]) {
      await page.setViewportSize({ width, height: 800 });
      const buttons = page.locator(".sv-top-btn");
      await expect(buttons).toHaveCount(2);
      for (const button of await buttons.all()) {
        await button.click();
        const menu = page.locator(".sv-menu-list");
        await expect(menu).toBeVisible();
        const edges = await menu.evaluate((list) =>
          [list, ...list.querySelectorAll("button, .sv-menu-note")].map((n) => {
            const r = n.getBoundingClientRect();
            const name = `${n.textContent}`.trim().slice(0, 40);
            return { name, left: r.left, right: r.right, cut: n.scrollWidth - n.clientWidth };
          }),
        );
        expect(edges.length).toBeGreaterThan(1);
        for (const edge of edges) {
          const at = `${lang} ${width}: ${edge.name}`;
          expect(edge.left, at).toBeGreaterThanOrEqual(0);
          expect(edge.right, at).toBeLessThanOrEqual(width);
          expect(edge.cut, at).toBeLessThanOrEqual(0);
        }
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
      }
    }
  }
});

test("AC29.12: English writes its own forms and says one document in the singular", async ({
  page,
}) => {
  const { posted, ready } = await seed(page);
  const net = await netOf(page, posted);
  // The posted document is 81 percent of the budget.
  const limit = Math.floor((net * 100) / 81);
  expect(shortPercent(net, limit, "en")).toBe("81%");
  await openEnvelope("Operations", "2026-11", limit);
  await insertFilelessDocument("dosyasiz.pdf");
  await page.goto(`/?doc=${ready}`);
  await switchLanguage(page, "en");
  const desk = page.getByRole("region", { name: en.desk.listLabel });
  const closed = desk.getByRole("region", { name: en.desk.board.sections.closed, exact: true });
  await expect(closed).toContainText("1 document");
  await expect(closed).not.toContainText("1 documents");

  const row = deskRow(page, ready);
  await expect(row).toContainText(formatMinor(await netOf(page, ready), "en"));
  await expect(row.locator(".sv-money")).toHaveText(/^₺\d{1,3}(,\d{3})*\.\d\d$/);
  await expect(row.locator(".sv-row-time")).toHaveText(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  await expect(desk.getByRole("img")).toContainText("81%");
  await expect(desk).not.toContainText("%81");

  await page.getByRole("banner").getByRole("button", { name: en.desk.periods.label }).click();
  await page.getByRole("button", { name: "November 2026" }).click();
  await expect(desk).toContainText(
    "1 open document without a readable date is not shown for this month.",
  );
});

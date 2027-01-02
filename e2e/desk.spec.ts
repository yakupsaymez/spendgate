import { E2E_OPERATOR } from "../playwright.config";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  asked,
  backToDesk,
  deskRow,
  expectStatus,
  list,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
const rows = (page: Page) => list(page).locator("button[data-row]");

test("keyboard: j/k move between documents, E jumps to the failing field, ⌘↵ saves", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-kdv-hatali.pdf");
  const quarantined = openedDocumentId(page);

  // Work order: the fixable quarantine comes first of the operator's two.
  await expect(sheet(page)).toContainText(tr.desk.full.position(1, 2));
  await page.locator("#main").focus();
  await page.keyboard.press("j");
  await expect.poll(() => openedDocumentId(page)).not.toBe(quarantined);
  await expectStatus(sheet(page), "EXTRACTED");
  await page.keyboard.press("k");
  await expect.poll(() => openedDocumentId(page)).toBe(quarantined);

  // A dirty draft belongs to its document: moving away and back starts clean.
  await expectStatus(sheet(page), "QUARANTINED", "ARITHMETIC_MISMATCH");
  await page.locator("#main").focus();
  await page.keyboard.press("e");
  const vat = sheet(page).getByLabel(line2Vat, { exact: true });
  await expect(vat).toBeFocused();
  await vat.fill("49,00");
  await vat.blur();
  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await expect(sheet(page).getByLabel(line2Vat, { exact: true })).toHaveValue("50,02");

  // Single keys are off while typing; ⌘↵ saves from the field.
  await page.keyboard.press("e");
  await vat.fill("50,00");
  await page.keyboard.press("j");
  await expect(vat).toHaveValue("50,00j");
  await vat.fill("50,00");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expectStatus(sheet(page), "EXTRACTED");
  // The saved document stays, and the list shows its row open in its new group.
  await backToDesk(page);
  await expect(deskRow(page, quarantined)).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, quarantined)).toContainText(tr.desk.blocks.row.noEnvelope("Kasım"));
});

test("S and ⌫ only open a confirmation; Cancel is focused and Esc closes it", async ({ page }) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);
  for (const [key, kind] of [
    ["s", "submit"],
    ["Backspace", "discard"],
  ] as const) {
    await page.locator("#main").focus();
    await page.keyboard.press(key);
    const question = asked(page, kind);
    const cancel = question.getByRole("button", { name: tr.common.actions.cancel.label });
    await expect(cancel).toBeFocused();
    // Keys meant for the desk do nothing while the question is open.
    await page.keyboard.press("j");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
  }
  await openDocument(page, id);
  await expectStatus(sheet(page), "EXTRACTED");
});

test("§8f: the budget pre-check stops in red once per row; a reservation in between is a 409", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const first = openedDocumentId(page);
  await upload(page, "fatura-onay.pdf");
  const second = openedDocumentId(page);

  const stopsIn = (id: string) => deskRow(page, id).locator(".sv-row-sub--stop");
  await backToDesk(page);
  await expect(stopsIn(first)).toHaveText(tr.desk.blocks.row.noEnvelope("Kasım"));
  await expect(stopsIn(second)).toHaveCount(1);

  // Room for one invoice only: both still look fine on the desk (precheck is per document).
  await openEnvelope("Operations", "2026-11", 500_000);
  await openDocument(page, second);
  await expect(sheet(page).locator(".why--stop")).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", { name: tr.common.actions.submit.label }),
  ).toBeVisible();

  // The other document is submitted behind this screen's back.
  const res = await page.request.post(`/documents/${first}/submit`);
  expect(res.status()).toBe(200);

  await sheet(page).getByRole("button", { name: tr.common.actions.submit.label }).click();
  const question = asked(page, "submit");
  const ok = question.getByRole("button", { name: tr.desk.ask.submit.ok, exact: true });
  await ok.click();
  await expect(question.getByRole("alert")).toContainText(
    tr.labels.errors.INSUFFICIENT_BUDGET.what,
  );
  // The desk refreshed: the row moved, its question and the focus with it.
  await expect(stopsIn(second)).toHaveText(tr.desk.blocks.row.short("2.000,00 ₺"));
  await expect(ok).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(deskRow(page, second)).toBeFocused();
  await openDocument(page, second);
  await expectStatus(sheet(page), "EXTRACTED");
  await expect(sheet(page).locator(".why--stop")).toHaveText(tr.desk.reasons.short("2.000,00 ₺"));
});

test("a document takes the whole screen and ← Masa returns, at every width", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await backToDesk(page);
  for (const width of [1279, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(sheet(page)).toHaveCount(0);
    await list(page).getByRole("link", { name: tr.desk.board.open }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await backToDesk(page);
    await expect(list(page)).toBeVisible();
  }
});

test("no hover-only content, no title attributes, no horizontal overflow (390/1280/1440, TR+EN)", async ({
  page,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-kdv-hatali.pdf");
  await expect(page.locator("[title]")).toHaveCount(0);
  await backToDesk(page);
  await expect(page.locator("[title]")).toHaveCount(0);

  const row = rows(page).last();
  const box = await row.boundingBox();
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text is what hover must not change.
  const text = await page.locator("body").innerText();
  await row.hover();
  expect(await row.boundingBox()).toEqual(box);
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text is what hover must not change.
  expect(await page.locator("body").innerText()).toBe(text);

  for (const lang of ["tr", "en"] as const) {
    await switchLanguage(page, lang);
    for (const width of [390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${lang} ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

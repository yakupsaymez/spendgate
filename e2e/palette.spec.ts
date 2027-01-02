import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { expect, test } from "./support/test";
import {
  backToDesk,
  deskRow,
  expectStatus,
  login,
  openedDocumentId,
  sheet,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

const p = tr.keys.palette;

test("⌘K finds a document in a closed group by invoice no, tax id or file name", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-zaman-asimi.pdf");
  const parseFailed = openedDocumentId(page);
  await upload(page, "fatura-tutarli.pdf");
  const extracted = openedDocumentId(page);
  await backToDesk(page);

  for (const [query, id] of [
    ["DMO2026000000001", extracted],
    ["1234567890", extracted],
    ["zaman-asimi", parseFailed],
  ] as const) {
    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByRole("combobox", { name: p.input });
    await expect(input).toBeFocused();
    await input.fill(query);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => openedDocumentId(page)).toBe(id);
    // The row opens in place, in its group, and takes the focus.
    await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
    await expect(deskRow(page, id)).toBeFocused();
  }
});

test("? opens the help; shortcuts stay off while typing in a field", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  await expectStatus(sheet(page), "QUARANTINED", "ARITHMETIC_MISMATCH");
  await page.locator("#main").focus();
  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: tr.keys.help.title });
  await expect(help).toContainText(tr.keys.help.submit);
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);

  const field = sheet(page).getByLabel(tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor), {
    exact: true,
  });
  await field.focus();
  await page.keyboard.press("?");
  await page.keyboard.press("u");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("form", { name: tr.documents.upload.title })).toHaveCount(0);
});

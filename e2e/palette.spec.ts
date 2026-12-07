import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { expectStatus, login, openedDocumentId, sheet, tr, upload } from "./support/ui";

test.beforeEach(resetDocuments);

const p = tr.keys.palette;

test("⌘K finds a document outside the current filter by invoice no, tax id or file name", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-zaman-asimi.pdf");
  const parseFailed = openedDocumentId(page);
  await upload(page, "fatura-tutarli.pdf");
  const extracted = openedDocumentId(page);

  // Move to "Okunuyor", where neither document lives.
  await page.locator("#main").focus();
  await page.keyboard.press("3");
  await expect(page.getByRole("tab", { name: new RegExp(tr.desk.tabs.reading) })).toHaveAttribute(
    "aria-selected",
    "true",
  );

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
  }
  await expectStatus(sheet(page), "QUARANTINED", "PARSE_FAILED");
  await expect(page.getByRole("tab", { name: new RegExp(tr.desk.tabs.mine) })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("? opens the help; shortcuts stay off while typing in a field", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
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

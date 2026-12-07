import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { discardOpen, expectStatus, login, sheet, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

for (const [row, file, reason] of [
  [1, "fatura-zaman-asimi.pdf", "PARSE_FAILED"],
  [2, "fatura-usd.pdf", "UNSUPPORTED_CONTENT"],
] as const) {
  test(`rows ${row}, 8: ${reason} is not correctable and can only be discarded`, async ({
    page,
  }) => {
    await login(page, E2E_OPERATOR);
    await upload(page, file);
    const detail = sheet(page);
    await expectStatus(detail, "QUARANTINED", reason);
    await expect(detail.getByText(tr.labels.reason[reason].note)).toBeVisible();
    await expect(detail.getByRole("button", { name: tr.common.actions.save.label })).toHaveCount(0);
    await discardOpen(page);
    await page.reload();
    await expectStatus(detail, "DISCARDED");
  });
}

test("Slice 9: an ARITHMETIC_MISMATCH document is corrected beside its invoice at 1440 px, without overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  const view = detail.locator(".fp-view");
  const right = detail.locator(".fp-content");
  await expect(view.locator('object[type="application/pdf"]')).toBeAttached();
  const form = right.getByRole("region", { name: tr.documents.correction.title });
  await expect(form).toBeVisible();
  const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
  await expect(form.getByLabel(line2Vat, { exact: true })).toBeVisible();

  const a = await view.boundingBox();
  const b = await form.boundingBox();
  if (!a || !b) throw new Error("preview or correction not laid out");
  // Side by side: the form starts right of the preview and overlaps it vertically.
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 1);
  expect(b.y).toBeLessThan(a.y + a.height);
  const overflow = await right.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

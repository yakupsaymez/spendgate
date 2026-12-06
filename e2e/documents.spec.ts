import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { carbon, expectStatus, login, sheet, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
const checks = tr.documents.correction.checks;

test("rows 3, 7, 6: the gate shows where the VAT breaks, a correction in the table extracts it, the ink stays", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  // Demo fake script: line 2 VAT is read 2 kuruş off → ARITHMETIC_MISMATCH.
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // A.2 §4: read, computed, difference and tolerance of the failing check, straight from the domain.
  const failing = detail
    .getByRole("table", { name: checks.title })
    .getByRole("row", { name: new RegExp(checks.lineVat(2)) });
  for (const text of ["50,02 TL", "50,00 TL", checks.kurus(2), checks.within(1), checks.failed]) {
    await expect(failing).toContainText(text);
  }

  await page.reload();
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 7: a correction that still breaks the ±1 kuruş VAT tolerance stays quarantined.
  const vatCell = detail.getByLabel(line2Vat, { exact: true });
  await vatCell.fill("51,00");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("status")).toContainText(
    tr.documents.correction.stillQuarantined(tr.labels.reason.ARITHMETIC_MISMATCH.label),
  );
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 6: the right value passes the whole gate again.
  await vatCell.fill("50,00");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("status")).toContainText(tr.common.actions.correct.done);
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.sheet.manuallyCorrected)).toBeVisible();
  // Q1 ink: the corrected cell keeps the first reading struck through beside it.
  await expect(detail.locator("del", { hasText: "50,02 TL" })).toBeVisible();
  await expect(
    carbon(page)
      .getByRole("listitem")
      .filter({ hasText: tr.labels.events.FIELD_CORRECTED })
      .filter({ hasText: tr.documents.audit.change(line2Vat, "51,00 TL", "50,00 TL") }),
  ).toBeVisible();

  await page.reload();
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.sheet.manuallyCorrected)).toBeVisible();
  await expect(detail.getByRole("button", { name: tr.common.actions.correct.label })).toHaveCount(
    0,
  );
});

test("money and dates in the wrong form are rejected before anything is sent", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED");
  await detail.getByLabel(line2Vat, { exact: true }).fill("50.00,5");
  // E1: a Turkish sheet takes gg.aa.yyyy; the ISO form or 31 February is refused, not guessed.
  const date = detail.getByLabel(tr.labels.fields.invoiceDate);
  await expect(date).toHaveValue("15.11.2026");
  await date.fill("31.02.2026");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("alert")).toContainText(tr.documents.correction.invalid.what);
  await expect(detail.getByLabel(line2Vat, { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expectStatus(detail, "QUARANTINED");
});

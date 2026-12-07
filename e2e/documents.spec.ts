import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import {
  announced,
  correctAndSave,
  expectStatus,
  history,
  login,
  sheet,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
const checks = tr.documents.correction.checks;
const pane = tr.documents.pane;

test("rows 3, 7, 6: the gate shows where the VAT breaks, a correction in place extracts it, the mark stays", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  // Demo fake script: line 2 VAT is read 2 kuruş off → ARITHMETIC_MISMATCH.
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");
  // §8a: the failing check is written once, in red, as an equation.
  await expect(detail.getByText(pane.stop(1))).toBeVisible();

  // A.2 §4: read, computed, difference and tolerance of the failing check, from the domain.
  await detail.getByText(pane.passedCount(6, 7)).click();
  const failing = detail
    .getByRole("table", { name: checks.title })
    .getByRole("row", { name: new RegExp(checks.lineVat(2)) });
  for (const text of ["50,02 ₺", "50,00 ₺", checks.kurus(2), checks.within(1), checks.failed]) {
    await expect(failing).toContainText(text);
  }

  // §8b: Save stays off until a value changed.
  const save = detail.getByRole("button", { name: tr.common.actions.save.label });
  await expect(save).toBeDisabled();

  await page.reload();
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 7: a correction that still breaks the ±1 kuruş VAT tolerance stays quarantined.
  await correctAndSave(page, line2Vat, "51,00");
  await announced(
    page,
    tr.documents.correction.stillQuarantined(tr.labels.reason.ARITHMETIC_MISMATCH.label),
  );
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 6: the right value passes the whole gate again; the live gate says so before saving.
  await detail.getByLabel(line2Vat, { exact: true }).fill("50,00");
  await expect(detail.getByText(pane.pass)).toBeVisible();
  await save.click();
  await announced(page, tr.documents.correction.passed);
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(pane.corrected)).toBeVisible();
  // Q1: the corrected cell keeps the AI's first reading struck through beside it.
  await expect(
    detail
      .getByRole("table", { name: tr.documents.sheet.lines })
      .locator("del", { hasText: "50,02 ₺" }),
  ).toBeVisible();
  await expect(
    history(page)
      .getByRole("listitem")
      .filter({ hasText: tr.labels.events.FIELD_CORRECTED })
      .filter({ hasText: tr.documents.audit.change(line2Vat, "51,00 ₺", "50,00 ₺") }),
  ).toBeVisible();

  await page.reload();
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(pane.corrected)).toBeVisible();
  await expect(detail.getByRole("button", { name: tr.common.actions.save.label })).toHaveCount(0);
});

test("money and dates in the wrong form are marked live and Save stays off", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED");
  const vat = detail.getByLabel(line2Vat, { exact: true });
  await vat.fill("50.00,5");
  // E1: a Turkish sheet takes gg.aa.yyyy; 31 February is refused, not guessed.
  await detail.getByText(tr.documents.correction.other).click();
  const date = detail.getByLabel(tr.labels.fields.invoiceDate);
  await expect(date).toHaveValue("15.11.2026");
  await date.fill("31.02.2026");
  await expect(detail.getByRole("alert")).toContainText(tr.documents.correction.invalid.what);
  await expect(vat).toHaveAttribute("aria-invalid", "true");
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expect(detail.getByRole("button", { name: tr.common.actions.save.label })).toBeDisabled();
  await expectStatus(detail, "QUARANTINED");
});

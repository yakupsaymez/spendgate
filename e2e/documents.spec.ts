import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { expectStatus, login, sheet, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);

test("rows 3, 7, 6: a VAT-misread invoice stays in quarantine across F5 and a correction extracts it", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  // Demo fake script: line 2 VAT is read 2 kuruş off → ARITHMETIC_MISMATCH.
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // The selected document and its quarantine state persist across a full reload.
  await page.reload();
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 7: a correction that still breaks the ±1 kuruş VAT tolerance stays quarantined.
  await detail.getByLabel(line2Vat, { exact: true }).fill("51,00");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("status")).toContainText(
    tr.documents.correction.stillQuarantined(tr.labels.reason.ARITHMETIC_MISMATCH.label),
  );
  await expectStatus(detail, "QUARANTINED", "ARITHMETIC_MISMATCH");

  // Row 6: the right value passes the whole gate again.
  await detail.getByLabel(line2Vat, { exact: true }).fill("50,00");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("status")).toContainText(tr.common.actions.correct.done);
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.sheet.manuallyCorrected)).toBeVisible();
  await expect(
    detail.getByRole("row", {
      name: new RegExp(`${tr.labels.events.FIELD_CORRECTED}.*${line2Vat}.*51,00 TL.*50,00 TL`),
    }),
  ).toBeVisible();

  await page.reload();
  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.sheet.manuallyCorrected)).toBeVisible();
  await expect(detail.getByRole("button", { name: tr.common.actions.correct.label })).toHaveCount(
    0,
  );
});

test("a money field in the wrong format is rejected before anything is sent", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "QUARANTINED");
  // "1.000" is a thousand in Turkish but the decimal comma is missing from "50.00,5".
  await detail.getByLabel(line2Vat, { exact: true }).fill("50.00,5");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expect(detail.getByRole("alert")).toContainText(tr.documents.correction.invalid.what);
  await expect(detail.getByLabel(line2Vat, { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expectStatus(detail, "QUARANTINED");
});

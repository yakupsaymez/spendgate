import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { carbon, expectStatus, login, sheet, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

test("rows 5, 4, 6: a re-uploaded invoice is quarantined as duplicate and the misread number is fixed", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const detail = sheet(page);
  await upload(page, "fatura-tutarli.pdf");
  await expectStatus(detail, "EXTRACTED");

  // Same VKN, "dmo-2026 000000001" normalizes to the key already held above.
  await upload(page, "fatura-mukerrer.pdf");
  await expectStatus(detail, "QUARANTINED", "DUPLICATE_CONFLICT");
  await expect(detail.getByText(tr.labels.reason.DUPLICATE_CONFLICT.note)).toBeVisible();

  await page.reload();
  await expectStatus(detail, "QUARANTINED", "DUPLICATE_CONFLICT");

  await detail.getByLabel(tr.labels.fields.invoiceNo).fill("DMO2026000000009");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();

  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.sheet.manuallyCorrected)).toBeVisible();
  await expect(
    carbon(page)
      .getByRole("listitem")
      .filter({ hasText: tr.labels.events.FIELD_CORRECTED })
      .filter({ hasText: tr.labels.fields.invoiceNo }),
  ).toBeVisible();
  // Q1 ink: the corrected invoice number is written over its struck first reading.
  await expect(detail.locator("del", { hasText: "dmo-2026 000000001" })).toBeVisible();
});

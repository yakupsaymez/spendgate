import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { correctAndSave, expectStatus, history, login, sheet, tr, upload } from "./support/ui";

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
  // Slice 16: the note names both keys (D1 or the e-Fatura ETTN); the LLM path keeps "correct".
  await expect(
    detail.getByText(
      "Aynı fatura başka canlı bir belgede: VKN ve fatura no ya da e-Fatura ETTN'i aynı. Gerçek mükerrerse elden çıkarın; AI yanlış okuduysa düzeltin.",
    ),
  ).toBeVisible();

  await page.reload();
  await expectStatus(detail, "QUARANTINED", "DUPLICATE_CONFLICT");

  await correctAndSave(page, tr.labels.fields.invoiceNo, "DMO2026000000009");

  await expectStatus(detail, "EXTRACTED");
  await expect(detail.getByText(tr.documents.pane.corrected)).toBeVisible();
  await expect(
    history(page)
      .getByRole("listitem")
      .filter({ hasText: tr.labels.events.FIELD_CORRECTED })
      .filter({ hasText: tr.labels.fields.invoiceNo }),
  ).toBeVisible();
  // Q1: the corrected invoice number sits beside its struck first reading.
  await expect(detail.locator("del", { hasText: "dmo-2026 000000001" })).toBeVisible();
});

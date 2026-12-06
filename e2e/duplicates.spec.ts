import { expect, type Page, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";

async function uploadDemo(page: Page, name: string): Promise<void> {
  await page.getByLabel("Fatura dosyası").setInputFiles({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-demo"),
  });
  await page.getByRole("button", { name: "Yükle" }).click();
}

test("OPERATOR sees a re-uploaded invoice quarantined as duplicate and fixes the misread number", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-posta").fill(E2E_OPERATOR.email);
  await page.getByLabel("Şifre").fill(E2E_OPERATOR.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  const detail = page.getByRole("region", { name: "Belge detayı" });
  await uploadDemo(page, "fatura-tutarli.pdf");
  await expect(detail.getByText("Durum: EXTRACTED")).toBeVisible();

  // Same VKN, "dmo-2026 000000001" normalizes to the key already held above.
  await uploadDemo(page, "fatura-mukerrer.pdf");
  await expect(detail.getByText("Durum: QUARANTINED (DUPLICATE_CONFLICT)")).toBeVisible();

  await page.reload();
  await expect(detail.getByText("Durum: QUARANTINED (DUPLICATE_CONFLICT)")).toBeVisible();

  await detail.getByLabel("Fatura no").fill("DMO2026000000009");
  await detail.getByRole("button", { name: "Düzelt ve doğrula" }).click();

  await expect(detail.getByText("Durum: EXTRACTED")).toBeVisible();
  await expect(detail.getByText("Elle düzeltildi")).toBeVisible();
  await expect(detail.getByText(/FIELD_CORRECTED.*invoiceNo/)).toBeVisible();
});

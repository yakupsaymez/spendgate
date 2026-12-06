import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";

test("OPERATOR uploads a VAT-mismatched invoice, it survives F5 in quarantine, and a correction extracts it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-posta").fill(E2E_OPERATOR.email);
  await page.getByLabel("Şifre").fill(E2E_OPERATOR.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  // Demo fake script: line 2 VAT is read 2 kuruş off → ARITHMETIC_MISMATCH.
  await page.getByLabel("Fatura dosyası").setInputFiles({
    name: "fatura-kdv-hatali.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-demo"),
  });
  await page.getByRole("button", { name: "Yükle" }).click();

  const detail = page.getByRole("region", { name: "Belge detayı" });
  await expect(detail.getByText("Durum: QUARANTINED (ARITHMETIC_MISMATCH)")).toBeVisible();

  // The selected document and its quarantine state persist across a full reload.
  await page.reload();
  await expect(detail.getByText("Durum: QUARANTINED (ARITHMETIC_MISMATCH)")).toBeVisible();

  await detail.getByLabel("Satır 2 — KDV (kuruş)").fill("5000");
  await detail.getByRole("button", { name: "Düzelt ve doğrula" }).click();

  await expect(detail.getByText("Durum: EXTRACTED")).toBeVisible();
  await expect(detail.getByText("Elle düzeltildi")).toBeVisible();
  await expect(detail.getByText(/FIELD_CORRECTED/)).toBeVisible();

  await page.reload();
  await expect(detail.getByText("Durum: EXTRACTED")).toBeVisible();
  await expect(detail.getByText("Elle düzeltildi")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Düzelt ve doğrula" })).toHaveCount(0);
});

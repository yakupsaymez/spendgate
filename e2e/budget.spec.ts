import { expect, type Page, test } from "@playwright/test";
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";

async function login(page: Page, creds: { email: string; password: string }): Promise<void> {
  await page.goto("/");
  await page.getByLabel("E-posta").fill(creds.email);
  await page.getByLabel("Şifre").fill(creds.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page.getByRole("button", { name: "Çıkış yap" })).toBeVisible();
}

test("FINANCE sets the envelope, OPERATOR submits, APPROVER posts once, FINANCE reverses", async ({
  page,
  browser,
}) => {
  await login(page, E2E_FINANCE);
  const envelopes = page.getByRole("region", { name: "Bütçe zarfları" });
  await envelopes.getByLabel("Departman").selectOption({ label: "Operations" });
  await envelopes.getByLabel("Dönem").fill("2026-11");
  await envelopes.getByLabel("Limit (TL)").fill("10.000,00");
  await envelopes.getByRole("button", { name: "Limiti kaydet" }).click();
  await expect(
    envelopes.getByRole("row", { name: /Operations 2026-11 10\.000,00 TL/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Çıkış yap" }).click();

  await login(page, E2E_OPERATOR);
  await page.getByLabel("Departman").selectOption({ label: "Operations" });
  await page.getByLabel("Fatura dosyası").setInputFiles({
    name: "fatura-onay.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-demo"),
  });
  await page.getByRole("button", { name: "Yükle" }).click();
  const detail = page.getByRole("region", { name: "Belge detayı" });
  await expect(detail.getByText("Durum: EXTRACTED")).toBeVisible();

  await detail.getByRole("button", { name: "Onaya sun" }).click();
  await expect(detail.getByText("Durum: RESERVED")).toBeVisible();
  const link = (await detail.getByLabel("Onay linki").textContent()) ?? "";
  expect(link).toMatch(/\/approve\/[A-Za-z0-9_-]{43}$/);

  // S2: the approver has no account; a fresh context carries no session cookie.
  const approverContext = await browser.newContext();
  expect(await approverContext.cookies()).toHaveLength(0);
  const approver = await approverContext.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("main", { name: "Fatura onayı" });
  await expect(approval.getByText("Net tutar: 3.500,00 TL")).toBeVisible();
  await approval.getByRole("button", { name: "Onayla" }).click();
  await expect(approval.getByText("Karar kaydedildi: POSTED")).toBeVisible();

  await approver.reload();
  await expect(approver.getByRole("alert")).toHaveText(/artık geçerli değil/);
  await approverContext.close();

  await page.reload();
  await expect(detail.getByText("Durum: POSTED")).toBeVisible();
  await page.getByRole("button", { name: "Çıkış yap" }).click();

  // Row 17: FINANCE reverses the posting with a mandatory reason (L4).
  await login(page, E2E_FINANCE);
  await page
    .getByRole("row", { name: /fatura-onay\.pdf/ })
    .getByRole("button", { name: "Aç" })
    .click();
  const reversal = detail.getByRole("form", { name: "Ters kayıt" });
  await expect(reversal.getByRole("button", { name: "Ters kayıt (REVERSE)" })).toBeDisabled();
  await reversal.getByLabel("Gerekçe").fill("Hatalı tedarikçi faturası");
  await reversal.getByRole("button", { name: "Ters kayıt (REVERSE)" }).click();
  await expect(detail.getByText("Durum: REVERSED")).toBeVisible();
  await expect(detail.getByText(/REVERSED .*Hatalı tedarikçi faturası/)).toBeVisible();
});

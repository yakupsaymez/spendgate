import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";

test("OPERATOR logs in via the real form, survives F5, and stays logged out after logout + F5", async ({
  page,
}) => {
  await page.goto("/");
  const loginButton = page.getByRole("button", { name: "Giriş yap" });
  const logoutButton = page.getByRole("button", { name: "Çıkış yap" });
  const identity = page.getByText(`${E2E_OPERATOR.email} (OPERATOR)`);

  // (a) real form login
  await expect(loginButton).toBeVisible();
  await page.getByLabel("E-posta").fill(E2E_OPERATOR.email);
  await page.getByLabel("Şifre").fill(E2E_OPERATOR.password);
  await loginButton.click();
  await expect(identity).toBeVisible();

  // (b) session survives a full reload
  await page.reload();
  await expect(identity).toBeVisible();
  await expect(logoutButton).toBeVisible();

  // (c) logout, then reload: must remain on the login screen
  await logoutButton.click();
  await expect(loginButton).toBeVisible();
  await page.reload();
  await expect(loginButton).toBeVisible();
  await expect(identity).toHaveCount(0);
  await expect(page.getByLabel("E-posta")).toHaveValue("");
});

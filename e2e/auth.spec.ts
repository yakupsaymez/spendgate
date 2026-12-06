import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { login, tr } from "./support/ui";

test("OPERATOR logs in via the real form, survives F5, and stays logged out after logout + F5", async ({
  page,
}) => {
  await page.goto("/");
  const loginButton = page.getByRole("button", { name: tr.common.actions.login.label });
  const logoutButton = page.getByRole("button", { name: tr.common.actions.logout.label });
  const identity = page.getByText(
    tr.common.auth.identity(E2E_OPERATOR.email, tr.common.roles.OPERATOR),
  );

  // (a) real form login
  await expect(loginButton).toBeVisible();
  await page.getByLabel(tr.common.auth.email).fill(E2E_OPERATOR.email);
  await page.getByLabel(tr.common.auth.password).fill(E2E_OPERATOR.password);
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
  await expect(page.getByLabel(tr.common.auth.email)).toHaveValue("");
});

test("a wrong password explains what happened and how to fix it", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel(tr.common.auth.email).fill(E2E_OPERATOR.email);
  await page.getByLabel(tr.common.auth.password).fill("wrong-password");
  await page.getByRole("button", { name: tr.common.actions.login.label }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(tr.labels.errors.INVALID_CREDENTIALS.what);
  await expect(alert).toContainText(tr.labels.errors.INVALID_CREDENTIALS.fix);
});

test("a session that drops mid-use returns to the login form with an explanation", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await page.context().clearCookies();
  // Any server call now answers 401 UNAUTHENTICATED; uploading triggers one.
  await page
    .getByLabel(tr.documents.upload.file)
    .setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(tr.labels.errors.UNAUTHENTICATED.what);
});

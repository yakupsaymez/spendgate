import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { accountButton, login, tr } from "./support/ui";

test("OPERATOR logs in via the real form, survives F5, and stays logged out after logout + F5", async ({
  page,
}) => {
  await page.goto("/");
  const loginButton = page.getByRole("button", { name: tr.common.actions.login.label });
  const logoutButton = page.getByRole("button", { name: tr.common.actions.logout.label });
  // Slice 29: who is signed in is inside the Desk's account menu.
  const identity = page.getByText(E2E_OPERATOR.email, { exact: true });
  const openAccount = () => accountButton(page).click();

  // (a) real form login
  await expect(loginButton).toBeVisible();
  await page.getByLabel(tr.common.auth.email).fill(E2E_OPERATOR.email);
  await page.getByLabel(tr.common.auth.password).fill(E2E_OPERATOR.password);
  await loginButton.click();
  await openAccount();
  await expect(identity).toBeVisible();

  // (b) session survives a full reload
  await page.reload();
  await openAccount();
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

const email = (page: Page) => page.getByRole("textbox", { name: "E-posta", exact: true });
const password = (page: Page) => page.getByLabel("Şifre", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Giriş yap", exact: true });

test("a wrong password says so in one notice above the fields (AC25.8)", async ({ page }) => {
  await page.goto("/");
  await email(page).fill(E2E_OPERATOR.email);
  await password(page).fill("wrong-password");
  await submit(page).click();
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("E-posta ya da şifre yanlış.");
  const [notice, field] = [await alert.boundingBox(), await email(page).boundingBox()];
  expect((notice?.y ?? 0) + (notice?.height ?? 0)).toBeLessThan(field?.y ?? 0);
});

/** What POST /auth/login can answer, and the sentence each answer gets (discovery, slice 25). */
const ANSWERS: { answer: string; status: number; body: unknown; tr: string; en: string }[] = [
  {
    answer: "401",
    status: 401,
    body: { error: "INVALID_CREDENTIALS" },
    tr: "E-posta ya da şifre yanlış.",
    en: "Email or password is incorrect.",
  },
  {
    answer: "400",
    status: 400,
    body: { success: false },
    tr: "E-posta ya da şifre yanlış.",
    en: "Email or password is incorrect.",
  },
  {
    answer: "429",
    status: 429,
    body: { error: "RATE_LIMITED" },
    tr: "Çok fazla deneme; birkaç dakika sonra yeniden deneyin.",
    en: "Too many attempts; try again in a few minutes.",
  },
  {
    answer: "403",
    status: 403,
    body: { error: "FORBIDDEN_ORIGIN" },
    tr: "Bu istek engellendi; Savak'ı kendi adresinden açıp yeniden deneyin.",
    en: "This request was blocked; open Savak from its own address and try again.",
  },
  {
    answer: "500",
    status: 500,
    body: "down",
    tr: "Beklenmeyen bir yanıt geldi; sayfayı yenileyip yeniden deneyin.",
    en: "The server answered unexpectedly; refresh the page and try again.",
  },
  {
    answer: "no answer",
    status: 0,
    body: null,
    tr: "Sunucuya ulaşılamadı; bağlantıyı kontrol edip yeniden deneyin.",
    en: "The server could not be reached; check the connection and try again.",
  },
];

for (const { answer, status, body, tr: turkish, en: english } of ANSWERS) {
  test(`AC25.6: ${answer} has its sentence, and it follows the language; the email stays`, async ({
    page,
  }) => {
    await page.route("**/auth/login", (route) =>
      status === 0 ? route.abort() : route.fulfill({ status, json: body }),
    );
    await page.goto("/");
    await email(page).fill("kisi@ornek.com.tr");
    await password(page).fill("ornek-sifre");
    await submit(page).click();
    await expect(page.getByRole("alert")).toHaveText(turkish);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("alert")).toHaveText(english);
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("kisi@ornek.com.tr");
    await page.getByRole("button", { name: "Türkçe" }).click();
    await expect(page.getByRole("alert")).toHaveText(turkish);
    await expect(email(page)).toHaveValue("kisi@ornek.com.tr");
  });
}

test("AC25.8: a field error sits under its field, takes the focus and leaves once fixed", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/auth/login", (route) => {
    requests += 1;
    return route.fulfill({ status: 401, json: { error: "INVALID_CREDENTIALS" } });
  });
  await page.goto("/");

  // Nothing is said before the button is pressed; then both, tied to their own fields (TS10).
  await expect(email(page)).toHaveAccessibleDescription("");
  await submit(page).click();
  await expect(email(page)).toHaveAccessibleDescription("E-posta girin.");
  await expect(email(page)).toHaveAttribute("aria-invalid", "true");
  await expect(password(page)).toHaveAccessibleDescription("Şifre girin.");
  await expect(email(page)).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const [error, field] = [
    await page.getByText("E-posta girin.").boundingBox(),
    await email(page).boundingBox(),
  ];
  expect(error?.y ?? 0).toBeGreaterThanOrEqual((field?.y ?? 0) + (field?.height ?? 0));

  // The errors speak the page's language too.
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByText("Enter your email.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
  await page.getByRole("button", { name: "Türkçe" }).click();

  // An address without a domain is no address; the error waits for a whole one.
  await email(page).fill("operator@ornek");
  await expect(email(page)).toHaveAccessibleDescription("");
  await email(page).press("Enter");
  await expect(email(page)).toHaveAccessibleDescription("E-posta geçerli değil.");
  await expect(email(page)).toBeFocused();
  await email(page).pressSequentially(".c");
  await expect(email(page)).toHaveAccessibleDescription("E-posta geçerli değil.");
  await email(page).pressSequentially("om");
  await expect(email(page)).toHaveAccessibleDescription("");
  await expect(email(page)).not.toHaveAttribute("aria-invalid", "true");

  // Only the password is missing: the focus goes there, past the good email.
  await submit(page).click();
  await expect(password(page)).toBeFocused();
  await password(page).fill(" ");
  await expect(password(page)).toHaveAccessibleDescription("");
  expect(requests).toBe(0);

  // A field error takes the place of the notice, and the notice does not come back with the fix.
  await submit(page).click();
  await expect(page.getByRole("alert")).toHaveText("E-posta ya da şifre yanlış.");
  await password(page).fill("");
  await submit(page).click();
  await expect(password(page)).toHaveAccessibleDescription("Şifre girin.");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await password(page).fill("x");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(requests).toBe(1);
});

test("TS9: the first Tab offers a way past the strip", async ({ page }) => {
  await page.goto("/");
  await expect(submit(page)).toBeVisible();
  const skip = page.getByRole("link", { name: "İçeriğe geç" });
  expect((await skip.boundingBox())?.y).toBeLessThan(-40);
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  expect((await skip.boundingBox())?.y).toBeGreaterThanOrEqual(0);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(email(page)).toBeFocused();
});

test("a session that drops mid-use returns to the login form with an explanation", async ({
  page,
}) => {
  // An open document would have loaded the departments already, and the form would ask nothing.
  await resetDocuments();
  await login(page, E2E_OPERATOR);
  await page.context().clearCookies();
  // Any server call now answers 401 UNAUTHENTICATED; opening the upload form loads departments.
  await page.getByRole("button", { name: tr.common.actions.openUpload.label }).click();
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Oturum sona erdi; yeniden giriş yapın.");
});

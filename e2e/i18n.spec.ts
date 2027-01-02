import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { flattenDictionary } from "../tests/i18n-flatten";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  accountButton,
  expectStatus,
  login,
  sheet,
  submitForApproval,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

const en = DICTIONARIES.en;
const KEYS = [...flattenDictionary(tr).keys()];

test.beforeAll(resetDocuments);

/** No dictionary key path ("documents.sheet.lines") ever reaches the screen. */
async function expectNoRawKeys(page: Page) {
  // biome-ignore lint/performance/useDomNodeTextContent: only rendered, visible text counts here.
  const text = await page.locator("body").innerText();
  expect(KEYS.filter((k) => text.includes(k))).toEqual([]);
}

test("AC25.3, AC25.5: Giriş and the approver have the new strip; the Desk has its own", async ({
  page,
}) => {
  await page.goto("/");
  const bar = page.getByRole("banner");
  const languages = bar.getByRole("group", { name: tr.common.lang.groupLabel });
  await expect(languages.getByRole("button")).toHaveText(["Türkçe", "English"]);
  await expect(languages).toHaveText("Türkçe·English");
  await expect(languages.getByRole("button", { pressed: true })).toHaveText("Türkçe");
  await expect(bar).toHaveClass("sv-strip");
  await expect(bar).toContainText("Savak");
  const [strip, last] = [
    await bar.boundingBox(),
    await languages.getByRole("button", { name: "English" }).boundingBox(),
  ];
  // The right end: the strip's 24 px padding, less the 8 px the button hangs over it.
  expect((last?.x ?? 0) + (last?.width ?? 0)).toBeCloseTo((strip?.width ?? 0) - 16, 0);

  await login(page, E2E_OPERATOR);
  await expect(page).toHaveTitle("Savak");
  // Slice 29: the language lives in the account menu, not at the end of the strip.
  await expect(bar).toContainText("Savak");
  await expect(accountButton(page)).toBeVisible();
  await expect(bar.getByRole("group", { name: tr.common.lang.groupLabel })).toHaveCount(0);

  await page.goto(`/approve/${"x".repeat(43)}`);
  await expect(bar).toHaveClass("sv-strip");
  await expect(bar).toHaveText("SavakFatura onayıTürkçe·English");
  await expect(bar.locator(".brand")).toHaveCount(0);
});

test("TR is the default; EN survives F5, applies to every screen and carries over to the approver", async ({
  page,
  context,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
  await expectNoRawKeys(page);

  await page.getByRole("button", { name: tr.common.lang.en }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByLabel(en.common.auth.email).fill(E2E_OPERATOR.email);
  await page.getByLabel(en.common.auth.password).fill(E2E_OPERATOR.password);
  await page.getByRole("button", { name: en.common.actions.login.label }).click();
  await accountButton(page).click();
  await expect(page.getByRole("button", { name: en.common.actions.logout.label })).toBeVisible();
  await expectNoRawKeys(page);
  await page.keyboard.press("Escape");

  // Switch back to TR for the shared helpers, upload, then go to EN on the sheet.
  await switchLanguage(page, "tr");
  await upload(page, "fatura-onay.pdf");
  await expectStatus(sheet(page), "EXTRACTED");
  const link = await submitForApproval(page);
  await page.getByRole("button", { name: tr.common.lang.en }).click();
  const enSheet = page.getByRole("region", { name: en.desk.paneLabel });
  await expect(enSheet.getByTestId("sheet-status")).toContainText(en.labels.status.RESERVED);
  await expect(enSheet).toContainText("₺3,500.00");
  await page.reload();
  await expect(enSheet.getByTestId("sheet-status")).toContainText(en.labels.status.RESERVED);
  await expectNoRawKeys(page);

  // Same browser, new tab: the approver page opens in the chosen language.
  const approver = await context.newPage();
  await approver.goto(link);
  await expect(approver.locator("html")).toHaveAttribute("lang", "en");
  const approval = approver.getByRole("region", { name: en.approval.title });
  await expect(
    approval.getByRole("button", { name: en.common.actions.approve.label }),
  ).toBeVisible();
  await expectNoRawKeys(approver);
  await approver.getByRole("button", { name: en.common.lang.tr }).click();
  await expect(approver.getByRole("region", { name: tr.approval.title })).toBeVisible();
  await expect(approver.locator("html")).toHaveAttribute("lang", "tr");
});

test("Slice 9: the preview and an upload error speak EN, with no raw key", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  // An unscripted name: the fake reader fails (PARSE_FAILED), but the file is stored and shown.
  await upload(page, "i18n-preview.pdf");
  await page.getByRole("button", { name: tr.common.lang.en }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  const enSheet = page.getByRole("region", { name: en.desk.paneLabel });
  const preview = enSheet.getByRole("region", {
    name: new RegExp(`^${en.documents.preview.title} PDF · \\d+ KB$`),
  });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("link", { name: en.documents.preview.openNewTab })).toBeVisible();
  await expect(enSheet.getByText(en.documents.pane.fileKind, { exact: true })).toBeVisible();

  // 415: a text file named .pdf, refused by its bytes.
  await enSheet.getByRole("button", { name: new RegExp(`← ${en.desk.full.back}`) }).click();
  await page.getByRole("button", { name: en.common.actions.openUpload.label }).click();
  const form = page.getByRole("form", { name: en.documents.upload.title });
  await form.getByLabel(en.documents.upload.file).setInputFiles({
    name: "fake.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>not an invoice</html>"),
  });
  await form.getByRole("button", { name: en.common.actions.upload.label, exact: true }).click();
  const alert = form.getByRole("alert");
  await expect(alert).toContainText(en.labels.errors.UNSUPPORTED_FILE_TYPE.what);
  await expect(alert).toContainText(en.labels.errors.UNSUPPORTED_FILE_TYPE.fix);
  await expect(alert).not.toContainText(tr.labels.errors.UNSUPPORTED_FILE_TYPE.what);
  await expectNoRawKeys(page);
});

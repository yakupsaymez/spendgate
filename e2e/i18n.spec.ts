import { expect, type Page, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { flattenDictionary } from "../tests/i18n-flatten";
import { openEnvelope, resetDocuments } from "./support/db";
import { expectStatus, sheet, submitForApproval, tr, upload } from "./support/ui";

const en = DICTIONARIES.en;
const KEYS = [...flattenDictionary(tr).keys()];

test.beforeAll(resetDocuments);

/** No dictionary key path ("documents.sheet.lines") ever reaches the screen. */
async function expectNoRawKeys(page: Page) {
  // biome-ignore lint/performance/useDomNodeTextContent: only rendered, visible text counts here.
  const text = await page.locator("body").innerText();
  expect(KEYS.filter((k) => text.includes(k))).toEqual([]);
}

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
  await expect(page.getByRole("button", { name: en.common.actions.logout.label })).toBeVisible();
  await expectNoRawKeys(page);

  // Switch back to TR for the shared helpers, upload, then go to EN on the sheet.
  await page.getByRole("button", { name: en.common.lang.tr }).click();
  await upload(page, "fatura-onay.pdf");
  await expectStatus(sheet(page), "EXTRACTED");
  const link = await submitForApproval(page);
  await page.getByRole("button", { name: tr.common.lang.en }).click();
  const enSheet = page.getByRole("region", { name: en.documents.sheetLabel });
  await expect(enSheet.getByTestId("sheet-status")).toContainText(en.labels.status.RESERVED);
  await expect(enSheet).toContainText("TRY 3,500.00");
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

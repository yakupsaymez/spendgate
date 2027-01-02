/** Slice 29: "Belge yükle" in the Sizde head, and the way from a refused file to the record. */
import { E2E_OPERATOR } from "../playwright.config";
import type { DeskRow } from "../src/contracts/desk";
import { openEnvelope, resetDocuments, setInvoiceDate } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  backToDesk,
  deskRow,
  expectStatus,
  freshPdf,
  list,
  login,
  openedDocumentId,
  sheet,
  tr,
  type UploadFile,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

const button = (page: Page) =>
  list(page).getByRole("button", { name: tr.common.actions.openUpload.label });
const form = (page: Page) => page.getByRole("form", { name: tr.documents.upload.title });

async function sendAgain(page: Page, file: UploadFile) {
  await button(page).click();
  await form(page).getByLabel(tr.documents.upload.file).setInputFiles(file);
  await form(page)
    .getByRole("button", { name: tr.common.actions.upload.label, exact: true })
    .click();
  await expect(form(page).getByRole("alert")).toContainText(tr.labels.errors.DUPLICATE_FILE.what);
  return form(page).getByRole("link", { name: tr.documents.upload.openExisting, exact: true });
}

test("the button and U open the form; Esc and a click outside close it", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  await button(page).click();
  await expect(form(page)).toBeVisible();
  await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  await button(page).click();
  await expect(form(page)).toHaveCount(0);

  await page.keyboard.press("u");
  await expect(form(page)).toBeVisible();
  await form(page).getByLabel(tr.documents.upload.department).focus();
  await page.keyboard.press("Escape");
  await expect(form(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();

  await button(page).click();
  await list(page).getByRole("heading", { level: 2 }).last().click();
  await expect(form(page)).toHaveCount(0);
});

test("a refused file opens the record the list does not carry, full screen", async ({ page }) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  const file = freshPdf("fatura-onay.pdf");
  await upload(page, file.name, "Operations", file);
  const id = openedDocumentId(page);
  const submitted = await page.request.post(`/documents/${id}/submit`);
  const { approvalLink } = (await submitted.json()) as { approvalLink: string };
  const token = new URL(approvalLink, page.url()).pathname.split("/").at(-1);
  expect((await page.request.post(`/approvals/${token}/approve`)).status()).toBe(200);
  await page.route("**/desk", async (route) => {
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({ json: rows.filter((r) => r.id !== id) });
  });
  await page.goto("/");

  const link = await sendAgain(page, file);
  await expect(link).toHaveText(tr.documents.upload.openExisting);
  await link.click();
  await expectStatus(sheet(page), "POSTED");
  expect(openedDocumentId(page)).toBe(id);
  await expect(page.locator("#pn-h")).toBeFocused();
});

test("with a month chosen, the record opens its row and the period gives way", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  const file = freshPdf("fatura-tutarli.pdf");
  await upload(page, file.name, "Operations", file);
  const holder = openedDocumentId(page);
  await upload(page, "fatura-onay.pdf");
  await setInvoiceDate(openedDocumentId(page), "2026-10-15");
  await page.goto("/?p=2026-10");
  await expect(deskRow(page, holder)).toHaveCount(0);

  const link = await sendAgain(page, file);
  await link.click();
  await expect(form(page)).toHaveCount(0);
  await expect(deskRow(page, holder)).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, holder)).toBeFocused();
  const period = page.getByRole("banner").getByRole("button", { name: tr.desk.periods.label });
  await expect(period).toContainText(tr.desk.periods.all);
  // The chosen month is back once the row is closed.
  await page.keyboard.press("Escape");
  await expect(period).toContainText("Ekim 2026");
  await expect(deskRow(page, holder)).toHaveCount(0);
});

test("an upload that went through opens the new row and keeps the focus there", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);
  await expect(deskRow(page, id)).toBeFocused();
});

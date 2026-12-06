import { expect, type Locator, type Page } from "@playwright/test";
import type { DocumentStatus, QuarantineReason } from "../../src/client/i18n/contract-types";
import { tr } from "../../src/client/i18n/dictionary";

export { tr };

const PDF = { mimeType: "application/pdf", buffer: Buffer.from("%PDF-demo") };

export async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto("/");
  await page.getByLabel(tr.common.auth.email).fill(creds.email);
  await page.getByLabel(tr.common.auth.password).fill(creds.password);
  await page.getByRole("button", { name: tr.common.actions.login.label }).click();
  await expect(page.getByRole("button", { name: tr.common.actions.logout.label })).toBeVisible();
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: tr.common.actions.logout.label }).click();
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
}

/** Uploads a demo invoice (FakeLLMAdapter picks its script by file name). */
export async function upload(page: Page, name: string, department = "Operations") {
  await page
    .getByRole("form", { name: tr.documents.upload.title })
    .getByLabel(tr.documents.upload.department)
    .selectOption({ label: department });
  await page.getByLabel(tr.documents.upload.file).setInputFiles({ name, ...PDF });
  await page.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
}

const stub = (page: Page) => page.getByRole("region", { name: tr.documents.stubLabel });
/** The open stub's carbon copy: the audit trail now lives in the stub column (L1). */
export const carbon = (page: Page) =>
  stub(page).getByRole("region", { name: tr.documents.audit.title });
export const sheet = (page: Page) => page.getByRole("region", { name: tr.documents.sheetLabel });

export async function expectStatus(
  scope: Locator,
  status: DocumentStatus,
  reason?: QuarantineReason,
) {
  const mark = scope.getByTestId("sheet-status");
  await expect(mark).toContainText(tr.labels.status[status]);
  if (reason) await expect(mark).toContainText(tr.labels.reason[reason].label);
}

export const openedDocumentId = (page: Page) =>
  new URLSearchParams(new URL(page.url()).hash.slice(1)).get("doc") ?? "";

/** OPERATOR submits the open document and returns the one-time approval link (A2). */
export async function submitForApproval(page: Page, label = tr.common.actions.submit.label) {
  const detail = sheet(page);
  await detail.getByRole("button", { name: label }).click();
  await expectStatus(detail, "RESERVED");
  const link = await detail.getByLabel(tr.documents.submit.linkLabel).inputValue();
  expect(link).toMatch(/\/approve\/[A-Za-z0-9_-]{43}$/);
  return link;
}

/** Opens a document from the stub list by its file name (the newest match). */
export async function openFromStub(page: Page, fileName: string) {
  await stub(page)
    .getByRole("button", { name: new RegExp(fileName.replace(".", "\\.")) })
    .first()
    .click();
}

/** Two-step discard (D3): the destructive step asks once more. */
export async function discardOpen(page: Page) {
  const detail = sheet(page);
  await detail.getByRole("button", { name: tr.common.actions.discard.label }).click();
  await detail
    .getByRole("group", { name: tr.common.actions.discard.label })
    .getByRole("button", { name: tr.common.actions.discard.label })
    .click();
  await expect(detail.getByRole("status")).toContainText(tr.common.actions.discard.done);
  await expectStatus(detail, "DISCARDED");
}

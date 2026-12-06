import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { expirePendingApproval, openEnvelope, resetDocuments } from "./support/db";
import {
  discardOpen,
  expectStatus,
  login,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

test("rows 10, 13: no envelope keeps the document on the desk; a rejection releases the block", async ({
  page,
  browser,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "EXTRACTED");

  await detail.getByRole("button", { name: tr.common.actions.submit.label }).click();
  const alert = detail.getByRole("alert");
  await expect(alert).toContainText(tr.labels.errors.ENVELOPE_NOT_FOUND.what);
  await expect(alert).toContainText(tr.labels.errors.ENVELOPE_NOT_FOUND.fix);
  await expectStatus(detail, "EXTRACTED");

  await openEnvelope("Operations", "2026-11", 1_000_000);
  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await approval.getByRole("button", { name: tr.common.actions.reject.label }).click();
  await expect(approval).toContainText(tr.approval.rejected);
  await ctx.close();

  await page.reload();
  await expectStatus(detail, "REJECTED");
});

test("rows 14, 15, 16: an expired link returns the block; the document is resubmitted, expires again, is discarded", async ({
  page,
  browser,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "EXTRACTED");
  const id = openedDocumentId(page);

  const expireVia = async (link: string) => {
    await expirePendingApproval(id);
    const ctx = await browser.newContext();
    const approver = await ctx.newPage();
    await approver.goto(link);
    await expect(approver.getByRole("alert")).toContainText(tr.labels.errors.TOKEN_GONE.what);
    await ctx.close();
    await page.reload();
    await expectStatus(detail, "EXPIRED");
  };

  await expireVia(await submitForApproval(page));
  await expect(detail.getByText(tr.documents.submit.expiredIntro)).toBeVisible();
  await expireVia(await submitForApproval(page, tr.common.actions.resubmit.label));
  await discardOpen(page);
});

test("row 11: an extracted document is discarded and its duplicate key is released", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await expectStatus(sheet(page), "EXTRACTED");
  await discardOpen(page);
  await upload(page, "fatura-mukerrer.pdf");
  await expectStatus(sheet(page), "EXTRACTED");
});

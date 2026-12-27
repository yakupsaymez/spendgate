import { E2E_OPERATOR } from "../playwright.config";
import { expirePendingApproval, openEnvelope, resetDocuments } from "./support/db";
import { expect, test } from "./support/test";
import {
  decide,
  discardOpen,
  expectStatus,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

test("rows 10, 13: no envelope blocks submitting in red; a rejection releases the block", async ({
  page,
  browser,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "EXTRACTED");
  const id = openedDocumentId(page);

  // §8f pre-check: without an envelope the submit button is replaced by the stop line.
  await expect(detail.getByText(tr.desk.reasons.noEnvelope).first()).toBeVisible();
  await expect(detail.getByRole("button", { name: tr.common.actions.submit.label })).toHaveCount(0);

  await openEnvelope("Operations", "2026-11", 1_000_000);
  await page.reload();
  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = await decide(approver, "reject");
  await expect(approval).toContainText("3.500,00 ₺ bütçeye geri döndü.");
  await ctx.close();

  await openDocument(page, id);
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
    await expect(approver.getByRole("heading", { name: "Link geçersiz" })).toBeVisible();
    await ctx.close();
    await openDocument(page, id);
    await expectStatus(detail, "EXPIRED");
  };

  await expireVia(await submitForApproval(page));
  await expect(detail.getByText(tr.documents.sentences.EXPIRED)).toBeVisible();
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

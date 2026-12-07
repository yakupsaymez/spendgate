import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { formatInstant } from "../src/client/format/time";
import { openEnvelope, pendingApprovalExpiresAt, resetDocuments } from "./support/db";
import {
  correctAndSave,
  decide,
  expectStatus,
  login,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

test("Q2: the approver sees lines, the corrected badge and the history by role, in Istanbul time", async ({
  page,
  browser,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const detail = sheet(page);
  const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
  await correctAndSave(page, line2Vat, "50,00");
  await expectStatus(detail, "EXTRACTED");
  const id = openedDocumentId(page);
  const link = await submitForApproval(page);
  const expiresAt = await pendingApprovalExpiresAt(id);

  // A browser on the US west coast must still see the Istanbul deadline (T1).
  const ctx = await browser.newContext({ timezoneId: "America/Los_Angeles" });
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expect(approval).toContainText(tr.approval.awaiting("Operations"));
  await expect(approval).toContainText(formatInstant(expiresAt, "tr"));
  await expect(approval).toContainText(tr.approval.istanbul);
  await expect(approval.getByText(tr.approval.correctedBadge(1))).toBeVisible();
  // Q2: the corrected cell shows its struck first reading.
  await expect(approval.locator("del", { hasText: "50,02 ₺" })).toBeVisible();

  const lines = approval.getByRole("table", { name: tr.documents.sheet.lines });
  await expect(lines.getByRole("row")).toHaveCount(3);
  const history = approval.getByRole("table", { name: tr.approval.history });
  await expect(
    history.getByRole("row", {
      name: new RegExp(`${line2Vat}.*50,02 ₺.*50,00 ₺.*${tr.labels.actors.OPERATOR}`),
    }),
  ).toBeVisible();
  await expect(approval).not.toContainText("@");

  // §7.4: no decision shortcut; the confirmation opens with Cancel focused, Esc closes it.
  await approver.keyboard.press("Enter");
  await expect(approver.getByRole("dialog")).toHaveCount(0);
  const region = await decide(approver, "approve");
  await expect(region).toContainText(tr.approval.approved("3.500,00 ₺"));
  await expect(region).toContainText(tr.approval.receipt.gone);
  await approver.reload();
  await expect(approver.getByRole("heading", { name: tr.approval.gone.title })).toBeVisible();
  await approver.goto("/approve/not-a-real-token");
  await expect(approver.getByRole("heading", { name: tr.approval.notFound.title })).toBeVisible();
  await ctx.close();
});

import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { formatInstant } from "../src/client/format/time";
import { openEnvelope, pendingApprovalExpiresAt, resetDocuments } from "./support/db";
import {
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
  await detail.getByLabel(line2Vat, { exact: true }).fill("50,00");
  await detail.getByRole("button", { name: tr.common.actions.correct.label }).click();
  await expectStatus(detail, "EXTRACTED");
  const link = await submitForApproval(page);
  const expiresAt = await pendingApprovalExpiresAt(openedDocumentId(page));

  // A browser on the US west coast must still see the Istanbul deadline (T1).
  const ctx = await browser.newContext({ timezoneId: "America/Los_Angeles" });
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expect(approval).toContainText(tr.approval.awaiting("Operations"));
  await expect(approval).toContainText(formatInstant(expiresAt, "tr"));
  await expect(approval).toContainText(tr.approval.istanbul);
  await expect(approval.getByText(tr.approval.correctedBadge(1))).toBeVisible();
  // Q2 ink: the corrected cell itself shows ballpoint over the struck first reading.
  await expect(approval.locator("del", { hasText: "50,02 TL" })).toBeVisible();

  const lines = approval.getByRole("table", { name: tr.documents.sheet.lines });
  await expect(lines.getByRole("row")).toHaveCount(3);
  const history = approval.getByRole("table", { name: tr.approval.history });
  await expect(
    history.getByRole("row", {
      name: new RegExp(`${line2Vat}.*50,02 TL.*50,00 TL.*${tr.labels.actors.OPERATOR}`),
    }),
  ).toBeVisible();
  await expect(approval).not.toContainText("@");
  await ctx.close();
});

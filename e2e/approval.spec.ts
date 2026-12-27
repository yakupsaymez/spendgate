import { E2E_OPERATOR } from "../playwright.config";
import { formatMoment } from "../src/client/format/time";
import { openEnvelope, pendingApprovalExpiresAt, resetDocuments } from "./support/db";
import { expect, test } from "./support/test";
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
  await expect(approval).toContainText("Onay bekliyor");
  await expect(approval).toContainText("Operations · Kasım 2026 bütçesi");
  await expect(approval).toContainText(
    `Son karar ${formatMoment(expiresAt, "tr", new Date())} (İstanbul)`,
  );
  await expect(approval.getByRole("button", { name: "Elle düzeltildi: 1 alan" })).toBeVisible();
  // Q2: the history strikes the first reading.
  await expect(approval.locator("del", { hasText: /^50,02$/ })).toBeVisible();

  // The head, two lines and the net total.
  const lines = approval.getByRole("table", { name: "Kalemler" });
  await expect(lines.getByRole("row")).toHaveCount(4);
  const history = approval.getByRole("table", { name: "Düzeltme geçmişi" });
  await expect(
    history.getByRole("row", { name: /Satır 2 KDV'si.*50,02.*50,00.*operatör/ }),
  ).toBeVisible();
  await expect(approval).not.toContainText("@");

  // No decision shortcut; the question opens on Vazgeç (`decide` checks it).
  await approver.keyboard.press("Enter");
  await expect(approver.getByRole("alertdialog")).toHaveCount(0);
  const region = await decide(approver, "approve");
  await expect(region).toContainText("3.500,00 ₺ deftere işlendi.");
  await expect(region).toContainText("Bu link artık geçersiz; sayfayı kapatabilirsiniz.");
  await approver.reload();
  await expect(approver.getByRole("heading", { name: "Link geçersiz" })).toBeVisible();
  await approver.goto("/approve/not-a-real-token");
  await expect(approver.getByRole("heading", { name: "Link bulunamadı" })).toBeVisible();
  await ctx.close();
});

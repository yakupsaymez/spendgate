import { expect, test } from "@playwright/test";
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import {
  carbon,
  expectStatus,
  login,
  logout,
  openFromStub,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

test("rows 9, 12, 17: FINANCE sets the envelope, OPERATOR submits, APPROVER posts once, FINANCE reverses", async ({
  page,
  browser,
}) => {
  await login(page, E2E_FINANCE);
  const envelopes = page.getByRole("region", { name: tr.budget.envelopes.title });
  const form = page.getByRole("form", { name: tr.budget.limitForm.title });
  await form.getByLabel(tr.budget.limitForm.department).selectOption({ label: "Operations" });
  // E1: the period is picked by month name and year, in the app's language.
  await form
    .getByLabel(tr.budget.limitForm.month, { exact: true })
    .selectOption({ label: "Kasım" });
  await form.getByLabel(tr.budget.limitForm.year, { exact: true }).selectOption("2026");
  await form.getByLabel(tr.budget.limitForm.limit).fill("10.000,00");
  await form.getByRole("button", { name: tr.common.actions.saveLimit.label }).click();
  await expect(form.getByRole("status")).toContainText(tr.common.actions.saveLimit.done);
  const zarf = envelopes.getByRole("article", {
    name: tr.budget.envelopes.envelopeOf("Operations"),
  });
  await expect(zarf).toContainText("10.000,00 TL");
  await logout(page);

  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const detail = sheet(page);
  await expectStatus(detail, "EXTRACTED");
  const link = await submitForApproval(page);
  await expect(detail.getByRole("status").first()).toContainText(tr.common.actions.submit.done);

  // S2: the approver has no account; a fresh context carries no session cookie.
  const approverContext = await browser.newContext();
  expect(await approverContext.cookies()).toHaveLength(0);
  const approver = await approverContext.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expect(approval).toContainText("3.500,00 TL");
  await approval.getByRole("button", { name: tr.common.actions.approve.label }).click();
  await expect(approval).toContainText(tr.approval.approved("3.500,00 TL"));

  await approver.reload();
  await expect(approver.getByRole("alert")).toContainText(tr.labels.errors.TOKEN_GONE.what);
  await approverContext.close();

  await page.reload();
  await expectStatus(detail, "POSTED");
  await logout(page);

  // Row 17: FINANCE reverses the posting with a mandatory reason (L4).
  await login(page, E2E_FINANCE);
  await openFromStub(page, "fatura-onay.pdf");
  const reversal = detail.getByRole("form", { name: tr.budget.reverse.title });
  const reverseButton = reversal.getByRole("button", { name: tr.common.actions.reverse.label });
  await expect(reverseButton).toBeDisabled();
  await reversal.getByLabel(tr.budget.reverse.reason).fill("Hatalı tedarikçi faturası");
  await reverseButton.click();
  await expect(detail.getByRole("status").first()).toContainText(tr.common.actions.reverse.done);
  await expectStatus(detail, "REVERSED");
  await expect(carbon(page)).toContainText("Hatalı tedarikçi faturası");
  await expect(zarf).toContainText("10.000,00 TL");
});

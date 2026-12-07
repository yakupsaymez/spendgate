import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import {
  decide,
  expectStatus,
  login,
  logout,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

const b = tr.budget;

test("rows 9, 12, 17: FINANCE sets the envelope, OPERATOR submits, APPROVER posts once, FINANCE reverses", async ({
  page,
  browser,
}) => {
  await login(page, E2E_FINANCE);
  await expect(page.getByText(b.empty)).toBeVisible();
  await page.getByRole("button", { name: tr.common.actions.newEnvelope.label }).click();
  const form = page.getByRole("form", { name: b.limitForm.title });
  await form.getByLabel(b.limitForm.department).selectOption({ label: "Operations" });
  // E1: the period is picked by month name and year, in the app's language.
  await form.getByLabel(b.limitForm.month, { exact: true }).selectOption({ label: "Kasım" });
  await form.getByLabel(b.limitForm.year, { exact: true }).selectOption("2026");
  await form.getByLabel(b.limitForm.limit).fill("10.000,00");
  await form.getByRole("button", { name: tr.common.actions.saveLimit.label }).click();
  const zarf = page.getByRole("article", { name: b.envelopeOf("Operations", "Kasım 2026") });
  await expect(zarf).toContainText("10.000,00 ₺");

  // E5 is modeless: the new "available" shows before saving; below the committed total is refused.
  const limit = zarf.getByLabel(b.limitEdit.label);
  await limit.fill("12.000,00");
  await expect(zarf).toContainText(b.limitEdit.after("12.000,00 ₺"));
  await zarf.getByRole("button", { name: tr.common.actions.saveLimit.label }).click();
  await expect(zarf.getByRole("status")).toContainText(tr.common.actions.saveLimit.done);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await logout(page);

  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  await expectStatus(sheet(page), "EXTRACTED");
  const id = openedDocumentId(page);
  const link = await submitForApproval(page);

  // S2: the approver has no account; a fresh context carries no session cookie.
  const approverContext = await browser.newContext();
  expect(await approverContext.cookies()).toHaveLength(0);
  const approver = await approverContext.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expect(approval).toContainText("3.500,00 ₺");
  await decide(approver, "approve");
  await expect(approval).toContainText(tr.approval.approved("3.500,00 ₺"));
  await approver.reload();
  await expect(approver.getByRole("alert")).toContainText(tr.labels.errors.TOKEN_GONE.what);
  await approverContext.close();

  await openDocument(page, id);
  await expectStatus(sheet(page), "POSTED");
  await logout(page);

  // Row 17: FINANCE reverses the posting with a mandatory reason (L4), from the envelope.
  await login(page, E2E_FINANCE);
  await expect(zarf).toContainText("8.500,00 ₺");
  const postings = zarf.getByRole("region", { name: new RegExp(b.postings) });
  await expect(postings).toContainText("DMO2026000000010");
  await postings.getByRole("button", { name: tr.common.actions.reverse.label }).click();
  const dialog = page.getByRole("dialog", { name: b.reverse.title });
  const confirm = dialog.getByRole("button", {
    name: tr.common.actions.reverse.label,
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(b.reverse.reason).fill("Hatalı tedarikçi faturası");
  await confirm.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const reversals = zarf.getByRole("region", { name: new RegExp(b.reversals) });
  await expect(reversals).toContainText("Hatalı tedarikçi faturası");
  await expect(reversals).toContainText(tr.labels.actors.FINANCE);
  // §3.2: the negative reversal amount is the one red figure on this screen.
  await expect(reversals.locator(".stop-ink")).toHaveText("−3.500,00 ₺");
  await expect(zarf).toContainText("12.000,00 ₺");
  await expect(postings.getByRole("button", { name: tr.common.actions.reverse.label })).toHaveCount(
    0,
  );

  // AC10.5: the envelope's ledger entries, paged on the server, and the whole filter as CSV.
  const entries = zarf.getByRole("region", { name: new RegExp(b.entries.title) });
  await expect(entries.getByRole("row")).toHaveCount(3);
  await entries.getByRole("button", { name: b.entries.kinds.REVERSAL }).click();
  await expect(entries.getByRole("row")).toHaveCount(2);
  await expect(entries).toContainText("Hatalı tedarikçi faturası");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    entries.getByRole("link", { name: b.entries.csv }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("ledger-2026-11.csv");
  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.toString("utf8").slice(1).trim().split("\r\n");
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(";-350000;");

  // AC10.3: nothing is held any more, so FINANCE can close the period behind a confirmation.
  await zarf.getByRole("button", { name: b.close.button }).click();
  const closing = page.getByRole("dialog", { name: b.close.title });
  await closing.getByRole("button", { name: b.close.button, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(zarf).toContainText(b.closedNote);
  await expect(zarf.getByLabel(b.limitEdit.label)).toHaveCount(0);

  await logout(page);

  // AC10.4 on the desk: the freed key re-uploads into the closed month; the pre-check says so
  // instead of "budget covers it", and SUBMIT stays visible but disabled.
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const again = sheet(page);
  await expectStatus(again, "EXTRACTED");
  await expect(again.getByText(tr.desk.reasons.periodClosed).first()).toBeVisible();
  await expect(again.getByText(tr.labels.precheck.OK)).toHaveCount(0);
  await expect(again.getByRole("button", { name: tr.common.actions.submit.label })).toBeDisabled();
});

test("A5: the current Istanbul month cannot be closed yet; the button is disabled with a reason", async ({
  page,
}) => {
  // 23:30 on 31 December in Istanbul: December 2026 has not ended (the browser clock only).
  await page.clock.setFixedTime(new Date("2026-12-31T20:30:00Z"));
  await login(page, E2E_FINANCE);
  await page.getByRole("button", { name: tr.common.actions.newEnvelope.label }).click();
  const form = page.getByRole("form", { name: b.limitForm.title });
  await form.getByLabel(b.limitForm.department).selectOption({ label: "Operations" });
  await form.getByLabel(b.limitForm.month, { exact: true }).selectOption({ label: "Aralık" });
  await form.getByLabel(b.limitForm.year, { exact: true }).selectOption("2026");
  await form.getByLabel(b.limitForm.limit).fill("1.000,00");
  await form.getByRole("button", { name: tr.common.actions.saveLimit.label }).click();
  const zarf = page.getByRole("article", { name: b.envelopeOf("Operations", "Aralık 2026") });
  const closeButton = zarf.getByRole("button", { name: b.close.button });
  await expect(closeButton).toBeDisabled();
  await expect(closeButton).toHaveAccessibleDescription(b.close.notEnded);
});

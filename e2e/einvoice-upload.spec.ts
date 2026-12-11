// Slice 15 (plan rev. 1 B, C): e-Fatura XML in the browser. No XML is ever rendered: no iframe,
// object or img for it on the desk or the approver screen; the raw file only downloads.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { openDepartment, openEnvelope, resetDocuments } from "./support/db";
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

const FIXTURES = join(process.cwd(), "tests/fixtures/einvoice");
const e = tr.documents.einvoice;
const xmlFile = (name: string, text = readFileSync(join(FIXTURES, name), "utf8")) => ({
  name: name.split("/").pop() as string,
  mimeType: "application/xml",
  buffer: Buffer.from(text),
});

/** XML is never rendered: no iframe, object or img inside the file pane. */
async function expectNoRendering(scope: Locator) {
  await expect(scope.getByText(e.noPreview)).toBeVisible();
  await expect(scope.locator(".fp-view iframe, .fp-view object, .fp-view img")).toHaveCount(0);
  await expect(scope.getByRole("link", { name: e.download })).toBeVisible();
}

test("XML → EXTRACTED with the e-Fatura badge, no rendering, raw file as an attachment; same on the approver screen", async ({
  page,
  browser,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  const file = xmlFile("temel-satis.xml");
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  await expect(pane.getByText(e.badge, { exact: true })).toBeVisible();
  await expect(pane).toContainText(e.scenario("TEMELFATURA", "SATIS"));
  await expect(pane).toContainText(e.supplier("AAA Anonim Şirketi", "1288331521"));
  await expectNoRendering(pane);

  const id = openedDocumentId(page);
  const res = await page.request.get(`/documents/${id}/file`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toMatch(/^attachment;/);

  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expectNoRendering(approval);
  await expect(approver.locator("iframe, object, img")).toHaveCount(0);
  await ctx.close();
});

test("UNSUPPORTED_CONTENT XML shows the raw cause and offers only DISCARD", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  const file = xmlFile("gib/IadeFaturasiOrnegi.xml");
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "UNSUPPORTED_CONTENT");
  await expect(pane).toContainText(e.cause("TYPE", "IADE"));
  await expect(pane.getByText(e.badge, { exact: true })).toBeVisible();
  const actions = pane.getByRole("group", { name: tr.desk.head.actions });
  await expect(actions.getByRole("button")).toHaveCount(1);
  const discard = actions.getByRole("button", { name: tr.common.actions.discard.label });
  await expect(discard).toBeVisible();
  await expectNoRendering(pane);
});

test("ARITHMETIC_MISMATCH XML cannot be corrected; only its department can change", async ({
  page,
}) => {
  await openDepartment("Facilities", "facilities-approver@spendgate.local");
  await login(page, E2E_OPERATOR);
  const text = readFileSync(join(FIXTURES, "temel-satis.xml"), "utf8")
    .replace("SGF2026000000101", "SGF2026000000777")
    .replace(">1950.15</cbc:PayableAmount>", ">1950.16</cbc:PayableAmount>");
  const file = xmlFile("temel-satis-odenecek.xml", text);
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "ARITHMETIC_MISMATCH");
  await expect(pane.getByText(e.locked)).toBeVisible();
  await expect(pane.locator("input")).toHaveCount(0);
  const save = pane.getByRole("button", { name: tr.common.actions.save.label });
  await expect(save).toBeDisabled();
  await pane.getByLabel(tr.labels.fields.departmentId).selectOption({ label: "Facilities" });
  await save.click();
  await expectStatus(pane, "QUARANTINED", "ARITHMETIC_MISMATCH");
  const chosen = pane.getByLabel(tr.labels.fields.departmentId).locator("option:checked");
  await expect(chosen).toHaveText("Facilities");
});

test("the PDF path is unchanged: rendered through the fake adapter", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const pane = sheet(page);
  await expect(pane.locator(".fp-view object[type='application/pdf']")).toHaveCount(1);
  await expect(pane.getByText(e.badge, { exact: true })).toHaveCount(0);
});

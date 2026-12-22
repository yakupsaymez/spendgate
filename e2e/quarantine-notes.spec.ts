// Slice 23D (ADR-0020): the desk's notes on a quarantined document, and the DOM nesting audit's
// positive control. SPENDGATE_SHOTS=<dir> also writes the screenshots; the tests run either way.
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { openDepartment, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Locator, test } from "./support/test";
import { expectStatus, login, sheet, submitForApproval, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

const SHOTS = process.env.SPENDGATE_SHOTS;
async function shoot(target: Locator, name: string) {
  if (SHOTS) await target.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test("AC23D.5: the invalid-draft notice has no block inside a paragraph", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");

  const nested: number[] = [];
  for (const lang of ["tr", "en"] as const) {
    const d = DICTIONARIES[lang];
    await page.getByRole("button", { name: d.common.lang[lang] }).click();
    const pane = page.getByRole("region", { name: d.desk.paneLabel });
    const line2Vat = d.labels.fields.line(2, d.labels.lineColumns.vatMinor);
    await pane.getByLabel(line2Vat, { exact: true }).fill("x");
    await expect(pane.getByRole("alert")).toContainText(d.documents.correction.invalid.what);
    await shoot(pane.locator("#fix"), `ac23d5-${lang}`);
    nested.push(await pane.locator("p div, p p").count());
  }
  expect(nested).toEqual([0, 0]);
});

test("AC23D.1: the approver reads Operations → Facilities", async ({ page, browser }) => {
  await openDepartment("Facilities", "facilities-approver@test.local");
  await openEnvelope("Facilities", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "ARITHMETIC_MISMATCH");
  const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
  await pane.getByLabel(line2Vat, { exact: true }).fill("50,00");
  const department = pane.getByLabel(tr.labels.fields.departmentId);
  if (!(await department.isVisible())) {
    await pane.getByText(tr.documents.correction.other, { exact: true }).click();
  }
  await department.selectOption({ label: "Facilities" });
  await pane.getByRole("button", { name: tr.common.actions.save.label }).click();
  await expectStatus(pane, "EXTRACTED");

  const link = await submitForApproval(page);
  const approver = await (await browser.newContext()).newPage();
  await approver.goto(link);
  const rows = approver.getByRole("region", { name: tr.approval.history }).getByRole("row");
  const moved = rows.filter({ hasText: tr.labels.fields.departmentId });
  await expect(moved.getByRole("cell").nth(1)).toHaveText("Operations");
  await expect(moved.getByRole("cell").nth(2)).toHaveText("Facilities");
});

// The title is fixed: e2e/support/test.ts expects exactly one warning from this test only.
test("AC23D.6: the audit catches a real React nesting warning in a browser.newContext() page", async ({
  browser,
}) => {
  // Left open on purpose: the audit's last round trip needs the page.
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.evaluate(async () => {
    const load = (id: string) => import(id);
    const { default: client } = await load("/@id/react-dom/client");
    const { default: react } = await load("/@id/react");
    const host = document.createElement("div");
    host.id = "nesting-control";
    document.body.append(host);
    client.createRoot(host).render(react.createElement("p", null, react.createElement("div")));
  });
  await expect(page.locator("#nesting-control p > div")).toHaveCount(1);
});

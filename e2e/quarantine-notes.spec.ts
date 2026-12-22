// Slice 23D (ADR-0020): the desk's notes on a quarantined document, and the DOM nesting audit's
// positive control. SPENDGATE_SHOTS=<dir> also writes the screenshots; the tests run either way.
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { resetDocuments } from "./support/db";
import { expect, type Locator, test } from "./support/test";
import { login, upload } from "./support/ui";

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

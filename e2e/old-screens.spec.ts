// Slice 27: the approver's page moves to Savak while the Desk, Budget and Admin stay as they were.
// The old screens keep the full year in every instant and the Desk keeps its own invoice pane.
// SPENDGATE_SHOTS=<dir> also writes the Desk with a fixed TICARIFATURA open, to compare two commits
// byte by byte; the tests run either way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import {
  adminRow,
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

/** The Desk's PDF, decided in the last test: the specs run in order on one database. */
let pdfId = "";
const SHOTS = process.env.SPENDGATE_SHOTS;
const COMMERCIAL = "ticari-satis-iskonto.xml";
/** An instant of an old screen: always with its year, TR and EN. */
const INSTANT = { tr: /\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}/, en: /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/ };

/** The value of a row in the Desk's "Belge bilgisi" list. */
const factOf = (scope: Locator, label: string) =>
  scope.locator("dt").filter({ hasText: label }).locator("xpath=following-sibling::dd[1]");

/**
 * The open document without the two things that may differ: the warning, whose words change in
 * this slice, leaves the layout (its height changes too), and the clock times lose their ink.
 */
async function shootDesk(page: Page, lang: "tr" | "en") {
  if (!SHOTS) return;
  const pane = page.getByRole("region", { name: DICTIONARIES[lang].desk.paneLabel });
  const warning = pane.locator(".fp-view .notice");
  await expect(warning).toHaveCount(1);
  // Wide and tall enough that nothing of the pane is cut off: what is not in the picture is not
  // compared.
  await page.setViewportSize({ width: 1920, height: 1500 });
  const hidden = await pane.evaluate((node) =>
    [node, ...node.querySelectorAll("*")]
      .filter((n) => !n.matches(".visually-hidden, .visually-hidden *"))
      .filter((n) => getComputedStyle(n).overflowX !== "visible" && n.scrollWidth > n.clientWidth)
      .map((n) => n.className),
  );
  expect(hidden).toEqual([]);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await warning.screenshot({ path: join(SHOTS, `masa-uyari-${lang}.png`) });
  const times = pane.getByText(INSTANT[lang]);
  await times.evaluateAll((nodes) => {
    for (const node of nodes) (node as HTMLElement).style.visibility = "hidden";
  });
  await warning.evaluate((node) => {
    (node as HTMLElement).style.display = "none";
  });
  await pane.screenshot({ path: join(SHOTS, `masa-${lang}.png`), animations: "disabled" });
}

test("the Desk keeps its invoice pane and writes every instant with its year, TR and EN", async ({
  page,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, COMMERCIAL, "Operations", {
    name: COMMERCIAL,
    mimeType: "application/xml",
    buffer: Buffer.from(
      signInPlace(readFileSync(join("tests/fixtures/einvoice", COMMERCIAL), "utf8")),
    ),
  });
  await expectStatus(sheet(page), "EXTRACTED");
  for (const lang of ["tr", "en"] as const) {
    if (lang === "en") await page.getByRole("button", { name: tr.common.lang.en }).click();
    const d = DICTIONARIES[lang].documents;
    const pane = page.getByRole("region", { name: DICTIONARIES[lang].desk.paneLabel });
    await expect(factOf(pane, d.pane.uploaded)).toHaveText(INSTANT[lang]);
    const view = pane.locator(".fp-split > .fp-view");
    await expect(view.getByRole("heading")).toHaveText(/^\S+ XML · \d+ KB$/);
    await expect(view.getByRole("region", { name: d.einvoice.preview.label })).toContainText(
      d.einvoice.preview.gross,
    );
    await expect(view.locator("a.fp-open")).toHaveText(`${d.einvoice.download} ↓`);
    await shootDesk(page, lang);
  }
});

test("a PDF on the Desk is always open, with its own link to a new tab", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  pdfId = openedDocumentId(page);
  const view = sheet(page).locator(".fp-split > .fp-view");
  await expect(view.locator(".fp-frame object")).toBeVisible();
  await expect(view.locator("a.fp-open")).toHaveText("Yeni sekmede aç →");
  await expect(view.locator("a.fp-open")).toHaveAttribute("target", "_blank");
  await expect(view.getByRole("button")).toHaveCount(0);
});

test("the Desk, Budget and Admin write a deadline, a posting and an account with the year", async ({
  page,
  browser,
}) => {
  await login(page, E2E_OPERATOR);
  await openDocument(page, pdfId);
  const link = await submitForApproval(page);
  await expect(sheet(page).locator(".pn-body")).toContainText(INSTANT.tr);
  const approver = await (await browser.newContext()).newPage();
  await approver.goto(link);
  await decide(approver, "approve");
  await approver.context().close();
  await logout(page);

  await login(page, E2E_FINANCE);
  const envelope = page.getByRole("article", {
    name: tr.budget.envelopeOf("Operations", "Kasım 2026"),
  });
  const entries = envelope.getByRole("region", { name: new RegExp(tr.budget.entries.title) });
  await expect(entries.getByRole("row").nth(1).getByRole("cell").first()).toHaveText(
    new RegExp(`^${INSTANT.tr.source}$`),
  );
  await page.goto("/?view=admin");
  // Slice 37: an account says the day it was opened, without the time.
  const opened = adminRow(page, E2E_FINANCE.email).getByRole("cell").last();
  await expect(opened).toHaveText(/^\d{2}\.\d{2}\.\d{4}$/);
});

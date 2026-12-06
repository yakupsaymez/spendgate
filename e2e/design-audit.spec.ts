import { type Page, test } from "@playwright/test";
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { Lang } from "../src/client/i18n/lang";
import { openEnvelope, resetDocuments } from "./support/db";
import { login, logout, openFromStub, sheet, submitForApproval, tr, upload } from "./support/ui";

// Screenshot pass for the A5 self-audit; never part of the gate.
test.skip(process.env.SPENDGATE_DESIGN_AUDIT !== "1", "design audit runs on request only");
test.setTimeout(120_000);

const WIDTHS = [360, 1280] as const;

async function shoot(page: Page, lang: Lang, name: string) {
  const switchTo = DICTIONARIES[lang].common.lang[lang];
  await page.getByRole("button", { name: switchTo }).click();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `design-audit/${lang}-${width}-${name}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: DICTIONARIES[lang].common.lang.tr }).click();
}

test("captures every screen in TR and EN at 360 and 1280 px", async ({ page, browser }) => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await page.goto("/");
  for (const lang of ["tr", "en"] as const) await shoot(page, lang, "login");

  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-kdv-hatali.pdf");
  for (const lang of ["tr", "en"] as const) await shoot(page, lang, "correction");
  await upload(page, "fatura-onay.pdf");
  const link = await submitForApproval(page);
  for (const lang of ["tr", "en"] as const) await shoot(page, lang, "operator");
  await page.setViewportSize({ width: 1280, height: 900 });

  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  for (const lang of ["tr", "en"] as const) await shoot(approver, lang, "approver");
  await approver.getByRole("button", { name: tr.common.actions.approve.label }).click();
  await approver.reload();
  for (const lang of ["tr", "en"] as const) await shoot(approver, lang, "gone");
  await ctx.close();

  await logout(page);
  await login(page, E2E_FINANCE);
  await openFromStub(page, "fatura-onay.pdf");
  await sheet(page).getByRole("form", { name: tr.budget.reverse.title }).waitFor();
  for (const lang of ["tr", "en"] as const) await shoot(page, lang, "finance");
});

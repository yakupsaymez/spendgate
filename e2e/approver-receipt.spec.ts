// Slice 27 (Makbuz, RetMakbuzu, C-6; BHY 14): the approver's receipts, on the boards' documents. The
// words are spelled out here on purpose, not read from the dictionary.
import type { ApprovalView } from "../src/client/api";
import {
  DECISION_REQUEST,
  heading,
  KIT,
  openStub,
  recorded,
  region,
  SRB,
  TGS,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";
import { decide } from "./support/ui";

/** The receipt of one decision on `view`, reached through the page. */
async function receiptOf(page: Page, view: ApprovalView, decision: "approve" | "reject") {
  await openStub(page, view);
  await page.unroute(DECISION_REQUEST);
  await page.route(DECISION_REQUEST, recorded(decision === "approve" ? "POSTED" : "REJECTED"));
  return decide(page, decision);
}

test("Makbuz: the server's time, two stamps, the trail; no role sentence (C-6)", async ({
  page,
}) => {
  const receipt = await receiptOf(page, KIT, "approve");
  await expect(receipt.getByText("143.560,45 ₺ deftere işlendi.", { exact: true })).toBeVisible();
  const stamps = receipt.locator("dl").first();
  await expect(stamps.locator("dt")).toHaveText(["Sunan", "Onaylayan"]);
  await expect(stamps.locator("dd")).toHaveText([
    /^SUNULDU\s*14\.12 21:53\s*operatör$/,
    /^ONAYLANDI\s*17\.12 16:47 \(İstanbul\)\s*asıl onaycı$/,
  ]);
  const facts = receipt.locator("dl").nth(1);
  await expect(facts.locator("dt")).toHaveText(["Tedarikçi", "Fatura no", "Bütçe"]);
  await expect(facts.locator("dd")).toHaveText([
    KIT.supplierName ?? "",
    "KIT2026000000039",
    "Tesis ve İdari İşler · Aralık 2026",
  ]);
  const steps = receipt.getByRole("list", { name: "Belgenin izi" }).getByRole("listitem");
  await expect(steps).toHaveText([
    /^Geçti: Kapıdan geçti\s*14\.12 21:47$/,
    /^Geçti: Onayda\s*14\.12 21:53$/,
    /^Şimdi: Deftere işlendi\s*17\.12 16:47$/,
  ]);
  await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
  await expect(receipt).toContainText("Bu link artık geçersiz; sayfayı kapatabilirsiniz.");
  await expect(receipt).not.toContainText("Rolünüz");
  await expect(receipt.getByText("(İstanbul)")).toHaveCount(1);
  await expect(receipt.getByRole("link")).toHaveCount(0);

  // The receipt stays while the language changes.
  await page.getByRole("button", { name: "English" }).click();
  const english = region(page, "en");
  await expect(english).toContainText("₺143,560.45 posted to the ledger.");
  await expect(english.locator("dl").first().locator("dd")).toHaveText([
    /^SUBMITTED\s*2026-12-14 21:53\s*operator$/,
    /^APPROVED\s*2026-12-17 16:47 \(Istanbul\)\s*primary approver$/,
  ]);
});

test("RetMakbuzu: a rejection by the backup; an unknown gate time leaves no dash", async ({
  page,
}) => {
  const view: ApprovalView = { ...TGS, approverRole: "BACKUP", gatePassedAt: null };
  await openStub(page, view);
  await expect(region(page)).toContainText("Rolünüz: yedek onaycı.");
  const receipt = await receiptOf(page, view, "reject");
  await expect(receipt).toContainText("67.120,00 ₺ bütçeye geri döndü.");
  await expect(receipt.locator("dl").first().locator("dt")).toHaveText(["Sunan", "Reddeden"]);
  await expect(receipt.locator("dl").first().locator("dd").nth(1)).toHaveText(
    /^REDDEDİLDİ\s*17\.12 16:47 \(İstanbul\)\s*yedek onaycı$/,
  );
  await expect(receipt.getByRole("listitem")).toHaveText([
    /^Geçti: Kapıdan geçti$/,
    /^Geçti: Onayda\s*16\.12 09:33$/,
    /^Şimdi: Reddedildi\s*17\.12 16:47$/,
  ]);
});

test("BHY 14: without a supplier name the invoice number is the heading, once", async ({
  page,
}) => {
  await openStub(page, SRB);
  await expect(heading(page, "SRB2026000000057")).toBeVisible();
  await expect(region(page).getByText("SRB2026000000057", { exact: true })).toHaveCount(1);
  await expect(
    region(page)
      .locator("dt")
      .filter({ hasText: /^Fatura no$/ }),
  ).toHaveCount(0);
  const id = region(page)
    .locator("dt")
    .filter({ hasText: /^TCKN$/ });
  await expect(id.locator("xpath=following-sibling::dd[1]")).toHaveText("274******18");
  const receipt = await receiptOf(page, SRB, "approve");
  await expect(receipt.locator("dl").nth(1).locator("dt")).toHaveText(["Fatura no", "Bütçe"]);
});

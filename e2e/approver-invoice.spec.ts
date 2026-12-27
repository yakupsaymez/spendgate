// Slice 27 (AC27.3, AC27.5, AC27.6, C-8; BHY 15): what the approver reads about the document, on real
// e-Fatura files that went through the gate. The invoice's own pane is in approver-pane.spec.ts. The
// words are spelled out here on purpose, not read from the dictionary.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { freshEttn } from "../tests/fixtures/einvoice/keys";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign";
import { region } from "./support/approval-view";
import { archiveDepartment, openDepartment, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import {
  decide,
  discardOpen,
  expectStatus,
  login,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

const FIXTURES = join(process.cwd(), "tests/fixtures/einvoice");
const xmlFile = (name: string, edit: (text: string) => string = (t) => t) => ({
  name,
  mimeType: "application/xml",
  buffer: Buffer.from(signInPlace(edit(readFileSync(join(FIXTURES, name), "utf8")))),
});

/** Uploads a signed e-Fatura, submits it and returns the approver's link. */
async function linkOf(page: Page, name: string, department = "Operations") {
  await login(page, E2E_OPERATOR);
  await upload(page, name, department, xmlFile(name));
  await expectStatus(sheet(page), "EXTRACTED");
  return submitForApproval(page);
}

const TICARI = {
  tr: [
    "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin.",
    "Savak bu süreyi izlemez.",
  ],
  en: [
    "Commercial invoice: Your decision in Savak does not reach GİB. Respond there separately within 8 days.",
    "Savak does not track this deadline.",
  ],
};
/** The warning beside the decision; the invoice pane's own copy is not this one. */
const warning = (scope: Locator) => scope.locator(".sv-standing");
const fact = (scope: Locator, label: string) =>
  scope
    .locator("dt")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .last()
    .locator("xpath=following-sibling::dd[1]");
const items = (scope: Locator, name = "Kalemler") => scope.getByRole("table", { name });

test("AC27.3, AC27.5, C-8: a commercial invoice with a line discount, TR and EN, to the receipt", async ({
  page,
}) => {
  const link = await linkOf(page, "ticari-satis-iskonto.xml");
  await page.goto(link);
  const approval = region(page);
  await expect(approval.getByRole("heading", { level: 1 })).toHaveText("AAA Anonim Şirketi");
  await expect(approval).toContainText("Operations · Kasım 2026 bütçesi");
  await expect(warning(approval)).toHaveRole("note");
  await expect(warning(approval).locator("p")).toHaveText(TICARI.tr);
  await expect(approval).toContainText("Tutar (KDV hariç)");
  await expect(approval).toContainText("KDV dahil 1.770,15 ₺ · KDV 283,65 ₺");
  await expect(approval).toContainText("Kontrol kapısından geçti · 7 kontrolün 7'si tutuyor");
  await expect(approval).toContainText("Bütçeye sığıyor.");
  await expect(approval).not.toContainText("Ödenecek 1");
  await expect(items(approval).getByRole("row")).toHaveText([
    /^Kalem\s*Net$/,
    /^Ofis sandalyesi\s*10 × 150,00 · iskonto 150,00 · %20 KDV\s*1\.350,00$/,
    /^Kitap\s*3 × 45,50 · %10 KDV\s*136,50$/,
    /^Net toplam\s*1\.486,50$/,
  ]);
  await expect(fact(approval, "VKN")).toHaveText("1288331521");
  await expect(fact(approval, "Fatura tarihi")).toHaveText("21.11.2026");
  await expect(fact(approval, "Kaynak")).toHaveText("e-Fatura · ticari · satış");
  await expect(fact(approval, "İmzalayan VKN")).toHaveText("9000000001");
  await expect(approval).toContainText(
    "İmzalayan tedarikçi olmayabilir. İptal durumu denetlenmedi.",
  );

  // AC27.5: the language is chosen in the strip; the page turns to it without opening again.
  const strip = page.getByRole("banner");
  await expect(strip).toHaveText("SavakFatura onayıTürkçe·English");
  await strip.getByRole("button", { name: "English" }).click();
  const english = region(page, "en");
  await expect(strip).toContainText("Invoice approval");
  await expect(warning(english).locator("p")).toHaveText(TICARI.en);
  await expect(english).toContainText("Operations · November 2026 budget");
  await expect(english).toContainText("Passed the gate · 7 of 7 checks hold");
  await expect(items(english, "Line items").getByRole("row").nth(1)).toHaveText(
    /^Ofis sandalyesi\s*10 × 150\.00 · discount 150\.00 · 20% VAT\s*1,350\.00$/,
  );
  await expect(fact(english, "Source")).toHaveText("e-Invoice · commercial · sale");
  await expect(fact(english, "Invoice date")).toHaveText("2026-11-21");
  await strip.getByRole("button", { name: "Türkçe" }).click();

  const receipt = await decide(page, "approve");
  await expect(receipt).toContainText("1.486,50 ₺ deftere işlendi.");
  await expect(warning(receipt).locator("p")).toHaveText(TICARI.tr);
});

test("AC27.6: an archived department, a withheld line and what is payable", async ({ page }) => {
  await openDepartment("Archive", "archive-approver@test.local");
  await openEnvelope("Archive", "2026-11", 1_000_000);
  const link = await linkOf(page, "tevkifat.xml", "Archive");
  await archiveDepartment("Archive");
  await page.goto(link);
  const approval = region(page);
  await expect(approval).toContainText("Archive (arşivli) · Kasım 2026 bütçesi");
  await expect(approval).toContainText("Tevkifat 180,00 ₺ · Ödenecek 1.020,00 ₺");
  await expect(approval).toContainText("7 kontrolün 7'si tutuyor");
  await expect(items(approval).getByRole("row").nth(1)).toHaveText(
    /^Temizlik hizmeti\s*10 × 100,00 · %20 KDV · tevkifat 9\/10\s*1\.000,00$/,
  );
  await expect(fact(approval, "Kaynak")).toHaveText("e-Fatura · temel · tevkifat");
  await expect(warning(approval)).toHaveCount(0);
  const receipt = await decide(page, "reject");
  await expect(receipt).toContainText("Archive (arşivli) · Kasım 2026");
});

test("a document discount is taken off the line total", async ({ page }) => {
  await page.goto(await linkOf(page, "belge-iskonto.xml"));
  const rows = items(region(page)).getByRole("row");
  await expect(rows.nth(4)).toHaveText(/^Satır toplamı\s*420,83$/);
  await expect(rows.nth(5)).toHaveText(/^Belge iskontosu\s*− 10,00$/);
  await expect(rows.nth(6)).toHaveText(/^Net toplam\s*410,83$/);
  await expect(region(page)).toContainText("10 kontrolün 10'u tutuyor");
});

test("a person's 11 digits are named TCKN and stay masked", async ({ page }) => {
  await page.goto(await linkOf(page, "temel-satis-tckn.xml"));
  await expect(fact(region(page), "TCKN")).toHaveText("100******46");
  await expect(fact(region(page), "Kaynak")).toHaveText("e-Fatura · temel · satış");
  await expect(region(page)).not.toContainText("10000000146");
});

test("BHY 15: an e-Fatura whose department was changed says so, not “corrected by hand”", async ({
  page,
}) => {
  await openDepartment("Facilities", "facilities-approver@test.local");
  await openEnvelope("Facilities", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "temel-satis.xml", "Operations", xmlFile("temel-satis.xml"));
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  const first = page.url();
  // The twin waits as a duplicate until the first one is discarded; only its department can change.
  const twin = xmlFile("temel-satis.xml", (t) =>
    t.replace(/<cbc:UUID>.*?</, `<cbc:UUID>${freshEttn()}<`),
  );
  await upload(page, "temel-satis.xml", "Operations", twin);
  await expectStatus(pane, "QUARANTINED", "DUPLICATE_CONFLICT");
  const second = page.url();
  await page.goto(first);
  await discardOpen(page);
  await page.goto(second);
  await pane.getByLabel(tr.labels.fields.departmentId).selectOption({ label: "Facilities" });
  await pane.getByRole("button", { name: tr.common.actions.save.label }).click();
  await expectStatus(pane, "EXTRACTED");

  await page.goto(await submitForApproval(page));
  const approval = region(page);
  const title = approval.getByRole("button", { name: "Departman değiştirildi" });
  await expect(title).toHaveAttribute("aria-expanded", "true");
  await expect(approval).not.toContainText("Elle düzeltildi");
  const history = approval.getByRole("table", { name: "Düzeltme geçmişi" });
  await expect(history.getByRole("row")).toHaveText([
    /^Alan\s*Eski\s*Yeni\s*Kim\s*Ne zaman$/,
    /^Departman\s*Operations\s*Facilities\s*operatör\s*\d\d\.\d\d(?:\.\d{4})? \d\d:\d\d$/,
  ]);
  await expect(history.locator("del")).toHaveText("Operations");
  await title.click();
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(history).toHaveCount(0);
});

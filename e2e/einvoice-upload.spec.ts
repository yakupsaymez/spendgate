// Slice 15 (plan rev. 1 B, C) and Slice 16 (AC16.3–AC16.5): e-Fatura XML in the browser. No XML
// is ever rendered: no iframe, object or img for it on the desk or the approver screen; the raw
// file only downloads. The preview is drawn from the stored fields only (E6).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { freshEttn, withKeys } from "../tests/fixtures/einvoice/keys";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign";
import { VARIANTS, variantXml } from "../tests/fixtures/einvoice/synthetic";
import { openDepartment, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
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
const en = DICTIONARIES.en;
const e = tr.documents.einvoice;
/** ADR-0016 §9: every upload is signed with the test root the API server trusts. */
const xmlFile = (name: string, text = readFileSync(join(FIXTURES, name), "utf8")) => ({
  name: name.split("/").pop() as string,
  mimeType: "application/xml",
  buffer: Buffer.from(signInPlace(text)),
});

/** XML is never rendered: no iframe, object or img inside the file pane. */
async function expectNoRendering(scope: Locator) {
  await expect(scope.locator(".fp-view iframe, .fp-view object, .fp-view img")).toHaveCount(0);
  await expect(scope.getByRole("link", { name: e.download })).toBeVisible();
}

/** AC16.3 (E6): the preview lists the stored fields as text, next to the download link. */
async function expectParsedPreview(scope: Locator, fields: { invoiceNo: string; ettn: string }) {
  await expectNoRendering(scope);
  const preview = scope.getByRole("region", { name: e.preview.label });
  await expect(preview).toContainText(fields.invoiceNo);
  await expect(preview).toContainText(fields.ettn);
  for (const label of [e.preview.net, e.preview.vat, e.preview.gross]) {
    await expect(preview).toContainText(label);
  }
}

/** AC27.3: the commercial invoice warning, word for word; two lines, in one fixed note. */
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
const ticari = (scope: Locator | Page, lang: "tr" | "en" = "tr") =>
  scope.getByRole("note").filter({ hasText: TICARI[lang][0] });
async function expectTicari(scope: Locator, lang: "tr" | "en" = "tr") {
  await expect(ticari(scope, lang)).toBeVisible();
  await expect(ticari(scope, lang).locator("p")).toHaveText(TICARI[lang]);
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
  const temel = { invoiceNo: "SGF2026000000101", ettn: "3b1f6e2a-9c4d-4e7b-8a15-2d6c0f9e7a41" };
  await expectParsedPreview(pane, temel);
  await expect(ticari(pane)).toHaveCount(0); // AC16.4: TEMELFATURA carries no warning

  const id = openedDocumentId(page);
  const res = await page.request.get(`/documents/${id}/file`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toMatch(/^attachment;/);

  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  // An e-Fatura's pane is closed until it is asked for (ADR-0028 §5).
  const invoice = approval.locator(".sv-ap-pane");
  await expect(invoice).toHaveCount(0);
  await approval.getByRole("button", { name: "Faturayı göster" }).click();
  await expect(invoice.locator("dl > div")).toHaveText([
    /^Tedarikçi.+ · \d{10}$/,
    `Fatura no${temel.invoiceNo}`,
    /^Fatura tarihi\d\d\.\d\d\.\d{4}$/,
    `ETTN${temel.ettn}`,
    /^Net \(bütçe esası\)[\d.]+,\d\d$/,
    /^KDV[\d.]+,\d\d$/,
    /^KDV dahil toplam[\d.]+,\d\d$/,
  ]);
  const download = approver.waitForEvent("download");
  await invoice.getByRole("link", { name: "Ham XML'i indir" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xml$/);
  await expect(approver.locator("iframe, object, img")).toHaveCount(0);
  // AC16.5: the approver sees the source and the invoice type; no warning for TEMELFATURA.
  await expect(approval).toContainText("e-Fatura · temel · satış");
  await expect(ticari(approval)).toHaveCount(0);
  await ctx.close();
});

test("AC16.4: a TICARIFATURA shows the fixed warning on the desk and the approver screen, TR and EN", async ({
  page,
  context,
}) => {
  await login(page, E2E_OPERATOR);
  const file = xmlFile("ticari-satis-iskonto.xml");
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  await expectTicari(pane);
  const link = await submitForApproval(page);

  await page.getByRole("button", { name: tr.common.lang.en }).click();
  const enPane = page.getByRole("region", { name: en.desk.paneLabel });
  await expectTicari(enPane, "en");

  const approver = await context.newPage(); // same context: opens in EN
  await approver.goto(link);
  const enApproval = approver.getByRole("region", { name: en.approval.title });
  // Beside the decision and in the invoice's pane: the same words twice (AC27.3).
  const beside = (scope: Locator) => scope.locator(".sv-ap-top");
  const inPane = (scope: Locator) => scope.locator(".sv-ap-pane");
  await expectTicari(beside(enApproval), "en");
  await expect(inPane(enApproval)).toHaveCount(0);
  await enApproval.getByRole("button", { name: "Show invoice" }).click();
  await expectTicari(inPane(enApproval), "en");
  await expect(enApproval).toContainText("e-Invoice · commercial · sale");
  await approver.getByRole("button", { name: en.common.lang.tr }).click();
  const trApproval = approver.getByRole("region", { name: tr.approval.title });
  await expectTicari(beside(trApproval));
  await expectTicari(inPane(trApproval));
});

test("AC16.4: the warning shows on a TICARIFATURA whose fields were not written (UNSUPPORTED_CONTENT)", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const v = VARIANTS.find((x) => x.name === "hassasiyet-fiyat") as (typeof VARIANTS)[number];
  const text = withKeys(variantXml(v), {
    invoiceNo: "SGF2026000000162",
    ettn: freshEttn(),
  }).replace(
    "<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>",
    "<cbc:ProfileID>TICARIFATURA</cbc:ProfileID>",
  );
  const file = xmlFile("ticari-hassasiyet.xml", text);
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "UNSUPPORTED_CONTENT");
  await expectTicari(pane);
  await expect(pane.getByText(e.noPreview)).toBeVisible();
});

test("AC16.3: an xml-stylesheet XML is previewed from its fields; the stylesheet never reaches the DOM", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const file = xmlFile("xml-stylesheet.xml");
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  await expectParsedPreview(pane, {
    invoiceNo: "SGF2026000000106",
    ettn: "5f2a9c3e-8b1d-4f7a-a6e2-9c4b0d3f1e85",
  });
  await expect(page.locator("iframe, object, img")).toHaveCount(0);
  expect(await page.content()).not.toContain("example.invalid");
});

test("AC16.3 (P3): markup in the supplier name is shown as text, never as HTML", async ({
  page,
}) => {
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs += 1;
    void d.dismiss();
  });
  await login(page, E2E_OPERATOR);
  const v = VARIANTS.find((x) => x.name === "tedarikci-adi-html") as (typeof VARIANTS)[number];
  const text = withKeys(variantXml(v), { invoiceNo: "SGF2026000000161", ettn: freshEttn() });
  const file = xmlFile("tedarikci-adi-html.xml", text);
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  await expect(pane.getByRole("region", { name: e.preview.label })).toContainText(
    "<img src=x onerror=alert(1)>",
  );
  await expect(page.locator("img, iframe, object")).toHaveCount(0);
  expect(dialogs).toBe(0);
});

test("E6: no client source writes raw HTML (dangerouslySetInnerHTML)", () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (
        /\.tsx?$/.test(name) &&
        readFileSync(path, "utf8").includes("dangerouslySetInnerHTML")
      )
        offenders.push(path);
    }
  };
  walk(join(process.cwd(), "src/client"));
  expect(offenders).toEqual([]);
});

test("AC16.1: an ETTN twin of the live temel-satis is DUPLICATE_CONFLICT with the XML note", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  // temel-satis.xml (first test) is RESERVED: its ETTN is live; the twin differs only in its number.
  const file = xmlFile("temel-satis-ettn-ikiz.xml");
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "DUPLICATE_CONFLICT");
  await expect(pane.getByText(e.locked)).toBeVisible();
  await expect(
    pane.getByText(
      "Aynı fatura başka canlı bir belgede: VKN ve fatura no ya da e-Fatura ETTN'i aynı. Gerçek mükerrerse elden çıkarın; diğer belge elden çıkarıldıysa bu belgeyi de elden çıkarıp dosyayı yeniden yükleyin.",
    ),
  ).toBeVisible();
  await expect(pane.getByText(/AI yanlış okuduysa/)).toHaveCount(0);
});

test("UNSUPPORTED_CONTENT XML shows the raw cause and offers only DISCARD", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  // ADR-0016 §1: the test PKI starts on 2026-01-01; signed on the 2009 IssueDate the signature
  // would be UNTRUSTED (CERT_TIME), which outranks UNSUPPORTED_CONTENT. Redated in memory only.
  const iade = readFileSync(join(FIXTURES, "gib/IadeFaturasiOrnegi.xml"), "utf8");
  const redated = iade.replace("<cbc:IssueDate>2009-01-09<", "<cbc:IssueDate>2026-11-20<");
  const file = xmlFile("gib/IadeFaturasiOrnegi.xml", redated);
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

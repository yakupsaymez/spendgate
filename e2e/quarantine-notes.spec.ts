// Slice 23D (ADR-0020): the desk's notes on a quarantined document, and the DOM nesting audit's
// positive control. SPENDGATE_SHOTS=<dir> also writes the screenshots; the tests run either way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { freshEttn, withKeys } from "../tests/fixtures/einvoice/keys";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "../tests/fixtures/einvoice/synthetic";
import { openDepartment, openEnvelope, resetDocuments, setStoredContent } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import {
  correctAndSave,
  discardOpen,
  expectStatus,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

const SHOTS = process.env.SPENDGATE_SHOTS;
async function shoot(target: Locator, name: string) {
  if (!SHOTS) return;
  // Tall enough that the pane never scrolls: its sticky header would cover the note.
  const page = target.page();
  const before = page.viewportSize();
  await page.setViewportSize({ width: before?.width ?? 1280, height: 1600 });
  await target.screenshot({ path: join(SHOTS, `${name}.png`) });
  if (before) await page.setViewportSize(before);
}

type Lang = "tr" | "en";
type Dict = (typeof DICTIONARIES)[Lang];

/** The approved copy (slice-23d.md Ek 2), spelled out so a changed sentence fails this spec. */
const COPY = {
  unsupported: {
    tr: "Belgenin içeriği kabul kurallarına uymuyor. Düzeltilemez; yalnız elden çıkarılır.",
    en: "The document's content does not meet the intake rules. It cannot be corrected; discard only.",
  },
  currency: { tr: "Para birimi: USD", en: "Currency: USD" },
  vatRate: { tr: "KDV oranı: %18", en: "VAT rate: 18%" },
  withholding: { tr: "Tevkifat oranı: 6/10", en: "Withholding ratio: 6/10" },
  noFields: {
    tr: "Belgenin alanları kaydedilmedi.",
    en: "No fields were stored for this document.",
  },
  arithmetic: {
    tr: "Tedarikçinin rakamları tutmuyor. Belgeyi elden çıkarın ya da tedarikçiden düzeltilmiş fatura isteyin; burada yalnız departman değişir.",
    en: "The supplier's figures do not add up. Discard the document or ask the supplier for a corrected invoice; only the department can change here.",
  },
  parseFailed: {
    tr: "Bu e-Fatura XML'inin alanları okunamadı. Düzeltilemez; elden çıkarıp tedarikçiden düzeltilmiş XML isteyin.",
    en: "The fields of this e-Fatura XML could not be read. It cannot be corrected; discard it and ask the supplier for a corrected XML.",
  },
  fixesTitle: { tr: "Departman değişikliği", en: "Department change" },
  pdfFixesTitle: { tr: "AI okudu · elle düzeltilen", en: "Read by AI · corrected by hand" },
} as const;

const TEMEL = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
let seq = 0;
/** Uploads temel-satis or a named variant with its own keys, signed with the test root. */
async function uploadXml(
  page: Page,
  opts: {
    variant?: string;
    invoiceNo?: string;
    sign?: false;
    edit?: (text: string) => string;
  } = {},
) {
  seq += 1;
  const variant = VARIANTS.find((v) => v.name === opts.variant);
  if (opts.variant && !variant) throw new Error(`no variant ${opts.variant}`);
  const invoiceNo = opts.invoiceNo ?? `SGF2026002330${String(seq).padStart(3, "0")}`;
  const keyed = withKeys(variant ? variantXml(variant) : TEMEL, { invoiceNo, ettn: freshEttn() });
  const text = opts.edit ? opts.edit(keyed) : keyed;
  const file = {
    name: `not-${seq}.xml`,
    mimeType: "application/xml",
    buffer: Buffer.from(opts.sign === false ? text : signInPlace(text)),
  };
  await upload(page, file.name, "Operations", file);
}

/** Runs the check in TR, then in EN, and leaves the page in TR. */
async function inBoth(page: Page, check: (pane: Locator, d: Dict, lang: Lang) => Promise<void>) {
  for (const lang of ["tr", "en"] as const) {
    const d = DICTIONARIES[lang];
    await page.getByRole("button", { name: d.common.lang[lang] }).click();
    await check(page.getByRole("region", { name: d.desk.paneLabel }), d, lang);
  }
  await page.getByRole("button", { name: tr.common.lang.tr }).click();
}

const gate = (pane: Locator, d: Dict) => pane.getByRole("region", { name: d.documents.pane.gate });
const causes = (pane: Locator, d: Dict) =>
  gate(pane, d).getByRole("list", { name: d.documents.einvoice.causes }).getByRole("listitem");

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

test("AC23D.2: an XML ARITHMETIC_MISMATCH shows its own note, TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { edit: (t) => t.replace(">1950.15</cbc:Pay", ">1950.16</cbc:Pay") });
  await expectStatus(sheet(page), "QUARANTINED", "ARITHMETIC_MISMATCH");
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p").first()).toHaveText(COPY.arithmetic[lang]);
    await expect(pane).not.toContainText(/\bAI\b/);
    await shoot(pane.locator(".pn-main"), `ac23d2-${lang}`);
  });
});

test("AC23D.3: a USD PDF lists only its currency", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-usd.pdf");
  await expectStatus(sheet(page), "QUARANTINED", "UNSUPPORTED_CONTENT");
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p")).toHaveText([COPY.unsupported[lang]]);
    await expect(causes(pane, d)).toHaveText([COPY.currency[lang]]);
  });
});

test("AC23D.3: a PDF with three causes lists all three, TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-usd.pdf");
  const id = openedDocumentId(page);
  await setStoredContent(id, { currency: "USD", vatRate: 18, withholdingTenths: 6 });
  await openDocument(page, id);
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p")).toHaveText([COPY.unsupported[lang]]);
    await expect(causes(pane, d)).toHaveText([
      COPY.currency[lang],
      COPY.vatRate[lang],
      COPY.withholding[lang],
    ]);
    await shoot(pane.locator(".pn-main"), `ac23d3-pdf-${lang}`);
  });
});

test("AC23D.3: a PDF without a computable cause shows only the sentence", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-usd.pdf");
  const id = openedDocumentId(page);
  await setStoredContent(id, { currency: "TRY", vatRate: 20, withholdingTenths: 0 });
  await openDocument(page, id);
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p")).toHaveText([COPY.unsupported[lang]]);
    await expect(gate(pane, d).getByRole("list")).toHaveCount(0);
    await shoot(pane.locator(".pn-main"), `ac23d3-pdf-eski-${lang}`);
  });
});

test("AC23D.3: an XML recipient cause is not called a currency or VAT problem", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { variant: "alici-uyusmaz" });
  await expectStatus(sheet(page), "QUARANTINED", "UNSUPPORTED_CONTENT");
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p").first()).toHaveText(COPY.unsupported[lang]);
    await expect(causes(pane, d)).toHaveText(["RECIPIENT_MISMATCH: 9205121120"]);
    await expect(gate(pane, d)).not.toContainText(/para birimi|KDV oranı|currency|VAT rate/i);
  });
});

test("AC23D.4: an XML PARSE_FAILED never mentions AI and says it once", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { variant: "profil-tip-eksik" });
  await expectStatus(sheet(page), "QUARANTINED", "PARSE_FAILED");
  await inBoth(page, async (pane, d, lang) => {
    // Exactly the reason note and the signature note: no second "no fields" line.
    const notes = gate(pane, d).locator("p");
    await expect(notes).toHaveCount(2);
    await expect(notes.first()).toHaveText(COPY.parseFailed[lang]);
    await expect(causes(pane, d)).toHaveText(["XML_MISSING_FIELD: ProfileID"]);
    await expect(pane).not.toContainText(/\bAI\b/);
    await shoot(pane.locator(".pn-main"), `ac23d4-${lang}`);
  });
});

test("AC23D.7: an XML without stored fields and an XML department change never mention AI", async ({
  page,
}) => {
  await openDepartment("Facilities", "facilities-approver@test.local");
  await login(page, E2E_OPERATOR);

  await uploadXml(page, { variant: "hassasiyet-fiyat" });
  await expectStatus(sheet(page), "QUARANTINED", "UNSUPPORTED_CONTENT");
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p").first()).toHaveText(COPY.unsupported[lang]);
    await expect(causes(pane, d)).toHaveText(["PRECISION_UNSUPPORTED: 45.5012"]);
    await expect(gate(pane, d).locator("p.mute")).toHaveText(COPY.noFields[lang]);
    await expect(pane).not.toContainText(/\bAI\b/);
    await shoot(pane.locator(".pn-main"), `ac23d7-alansiz-${lang}`);
  });

  await uploadXml(page, { variant: "hassasiyet-miktar", sign: false });
  await expectStatus(sheet(page), "QUARANTINED", "SIGNATURE_INVALID");
  await inBoth(page, async (pane, d, lang) => {
    await expect(gate(pane, d).locator("p.mute")).toHaveText(COPY.noFields[lang]);
    await expect(pane).not.toContainText(/\bAI\b/);
    await shoot(pane.locator(".pn-main"), `ac23d7-imzasiz-${lang}`);
  });

  // Same invoice number, its own ETTN: the twin passes once the first is discarded and it moves.
  const invoiceNo = "SGF2026000023999";
  await uploadXml(page, { invoiceNo });
  const holder = openedDocumentId(page);
  await expectStatus(sheet(page), "EXTRACTED");
  await uploadXml(page, { invoiceNo });
  const twin = openedDocumentId(page);
  await expectStatus(sheet(page), "QUARANTINED", "DUPLICATE_CONFLICT");
  await openDocument(page, holder);
  await discardOpen(page);
  await openDocument(page, twin);
  await sheet(page).getByLabel(tr.labels.fields.departmentId).selectOption({ label: "Facilities" });
  await sheet(page).getByRole("button", { name: tr.common.actions.save.label }).click();
  await expectStatus(sheet(page), "EXTRACTED");
  await inBoth(page, async (pane, _d, lang) => {
    const fixes = pane.getByRole("region", { name: COPY.fixesTitle[lang], exact: true });
    await expect(fixes.getByRole("listitem")).toHaveCount(1);
    await expect(fixes).toContainText("Operations");
    await expect(fixes).toContainText("Facilities");
    await expect(pane).not.toContainText(/\bAI\b/);
    await shoot(pane.locator(".pn-main"), `ac23d7-departman-${lang}`);
  });
});

test("AC23D.7: a PDF keeps its AI title, and its PARSE_FAILED note stands alone", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-zaman-asimi.pdf");
  await expectStatus(sheet(page), "QUARANTINED", "PARSE_FAILED");
  await inBoth(page, async (pane, d) => {
    await expect(gate(pane, d).locator("p")).toHaveText([d.labels.reason.PARSE_FAILED.note]);
  });

  await upload(page, "fatura-kdv-hatali.pdf");
  await expectStatus(sheet(page), "QUARANTINED", "ARITHMETIC_MISMATCH");
  // Any saved correction lists itself; this one keeps the document off the duplicate key.
  const line2Vat = tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor);
  await correctAndSave(page, line2Vat, "50,03");
  await inBoth(page, async (pane, _d, lang) => {
    await expect(
      pane.getByRole("region", { name: COPY.pdfFixesTitle[lang], exact: true }),
    ).toBeVisible();
  });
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

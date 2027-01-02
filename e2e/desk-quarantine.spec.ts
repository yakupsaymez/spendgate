/** Slice 29, AC29.9 (#168): what an open quarantined row says, TR and EN. */
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { uploadXml } from "./support/einvoice-docs";
import { expect, type Locator, type Page, test } from "./support/test";
import { backToDesk, login, openedDocumentId, switchLanguage, upload } from "./support/ui";

test.beforeEach(resetDocuments);

type Lang = "tr" | "en";
const openRow = (page: Page, id: string) => page.locator(`li:has(> button[data-row="${id}"])`);

/** Leaves the just uploaded document as an open row and reads it in both languages. */
async function inRow(page: Page, check: (row: Locator, lang: Lang) => Promise<void>) {
  const id = openedDocumentId(page);
  await backToDesk(page);
  await page.goto(`/?doc=${id}`);
  for (const lang of ["tr", "en"] as const) {
    await switchLanguage(page, lang);
    await check(openRow(page, id), lang);
  }
  await switchLanguage(page, "tr");
}

const line = (row: Locator, text: string) => row.getByText(text, { exact: true });
const UNSUPPORTED = {
  tr: "Savak bu faturayı işleyemiyor.",
  en: "Savak cannot process this invoice.",
};

test("an unreadable PDF asks for a readable copy", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-zaman-asimi.pdf");
  await inRow(page, async (row, lang) => {
    const words = {
      tr: "Elle düzeltilmez; okunur bir kopya gerekir.",
      en: "Cannot be corrected by hand; a readable copy is needed.",
    };
    await expect(line(row, words[lang])).toBeVisible();
  });
});

test("#168: an unreadable e-Fatura asks for a corrected one, never to upload again", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { variant: "profil-tip-eksik" });
  await inRow(page, async (row, lang) => {
    const words = {
      tr: "e-Fatura'nın alanları okunamadı. Tedarikçiden düzeltilmiş e-Fatura isteyin.",
      en: "The fields of this e-Invoice could not be read. Ask the supplier for a corrected e-Invoice.",
    };
    await expect(line(row, words[lang])).toBeVisible();
    await expect(row).not.toContainText(/yeniden yükle|upload again/i);
    // The raw parse code stays on the full screen.
    await expect(row).not.toContainText("XML_MISSING_FIELD");
  });
});

test("an e-Fatura whose figures do not add up cannot have values corrected", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { edit: (t) => t.replace(">1950.15</cbc:Pay", ">1950.16</cbc:Pay") });
  await inRow(page, async (row, lang) => {
    const words = {
      tr: "e-Fatura'da değer düzeltilemez; tedarikçiden düzeltilmiş belge isteyin.",
      en: "Values cannot be corrected on an e-Invoice; ask the supplier for a corrected document.",
    };
    await expect(line(row, words[lang])).toBeVisible();
  });
});

test("unsupported content: one sentence and the named causes, for a PDF and an e-Fatura", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-usd.pdf");
  await inRow(page, async (row, lang) => {
    await expect(line(row, UNSUPPORTED[lang])).toBeVisible();
    const causes = { tr: "Para birimi: USD", en: "Currency: USD" };
    await expect(row.getByRole("listitem")).toHaveText([causes[lang]]);
  });

  await uploadXml(page, { variant: "alici-uyusmaz" });
  await inRow(page, async (row, lang) => {
    await expect(line(row, UNSUPPORTED[lang])).toBeVisible();
    const causes = {
      tr: "Alıcı şirketimiz değil: 9205121120",
      en: "Buyer is not our company: 9205121120",
    };
    await expect(row.getByRole("listitem")).toHaveText([causes[lang]]);
    await expect(row).not.toContainText("RECIPIENT_MISMATCH");
  });
});

test("an unsigned e-Fatura: what is wrong, that revocation was not checked, what to do", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { sign: false });
  await inRow(page, async (row, lang) => {
    const words = {
      tr: [
        "Belgede imza yok.",
        "İptal durumu denetlenmedi.",
        "Tedarikçiden imzalı aslını isteyin.",
      ],
      en: [
        "The document is not signed.",
        "Revocation was not checked.",
        "Ask the supplier for the signed original.",
      ],
    };
    for (const text of words[lang]) await expect(line(row, text)).toBeVisible();
  });
});

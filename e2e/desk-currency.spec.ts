/** Slice 29, AC29.14: a document in dollars never reads in lira, on its row or full screen. */
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { Lang } from "../src/client/i18n/lang";
import { resetDocuments } from "./support/db";
import { uploadXml } from "./support/einvoice-docs";
import { expect, type Page, test } from "./support/test";
import {
  backToDesk,
  deskRow,
  group,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(resetDocuments);

const fullSheet = (page: Page, lang: Lang) =>
  page.getByRole("region", { name: DICTIONARIES[lang].desk.paneLabel });

/** The row, its open state and its group head, then the full screen; no lira anywhere. */
async function inDollars(page: Page, id: string, amounts: Record<Lang, string[]>) {
  for (const lang of ["tr", "en"] as const) {
    const d = DICTIONARIES[lang];
    await page.goto(`/?doc=${id}`);
    await switchLanguage(page, lang);
    const dead = page.getByRole("region", { name: d.desk.board.groups.uncorrectable, exact: true });
    await expect(deskRow(page, id)).toContainText(amounts[lang][0] ?? "");
    const open = page.locator(`li:has(> button[data-row="${id}"])`);
    await expect(open).toContainText(d.documents.pane.unsupported.CURRENCY("USD"));
    await expect(dead).not.toContainText("₺");
    // Shut, a group says its total; one with a foreign currency says none.
    const head = dead.getByRole("heading", { level: 3 }).getByRole("button");
    await deskRow(page, id).click();
    await head.click();
    await expect(head).toHaveAttribute("aria-expanded", "false");
    await expect(head).not.toContainText(/USD|₺|\d[.,]\d\d/);

    await page.goto(`/?doc=${id}&open=1`);
    const full = fullSheet(page, lang);
    for (const amount of amounts[lang]) await expect(full).toContainText(amount);
    await expect(full).not.toContainText("₺");
    // The discard question stands in the row, under the amount in its own currency.
    await full.getByRole("button", { name: d.common.actions.discard.label }).click();
    const question = page.getByRole("region", { name: d.desk.ask.discard.question });
    await expect(open).toContainText(amounts[lang][0] ?? "");
    await expect(open).not.toContainText("₺");
    await question.getByRole("button", { name: d.common.actions.cancel.label }).click();
  }
  await switchLanguage(page, "tr");
}

test("AC29.14: a USD PDF, its lines, sums and gate table, TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-usd.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);
  await expect(group(page, tr.desk.board.groups.uncorrectable)).toBeVisible();
  // Net, gross, a unit price and a line VAT.
  await inDollars(page, id, {
    tr: ["3.500,00 USD", "4.150,00 USD", "1.500,00 USD", "600,00 USD"],
    en: ["3,500.00 USD", "4,150.00 USD", "1,500.00 USD", "600.00 USD"],
  });
});

test("AC29.14: a USD e-Fatura, its preview and lines, TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await uploadXml(page, { variant: "parite-usd" });
  const id = openedDocumentId(page);
  await openDocument(page, id);
  await expect(
    sheet(page).getByRole("region", { name: tr.documents.einvoice.preview.label }),
  ).toContainText("1.950,15 USD");
  await backToDesk(page);
  await inDollars(page, id, {
    tr: ["1.636,50 USD", "1.950,15 USD"],
    en: ["1,636.50 USD", "1,950.15 USD"],
  });
});

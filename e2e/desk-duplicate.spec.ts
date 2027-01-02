/** Slice 29: what an open duplicate says about the recorded document (K29.3), TR and EN. */
import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { DeskRow } from "../src/contracts/desk";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  backToDesk,
  group,
  login,
  openedDocumentId,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

test.beforeEach(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

const AGAIN = {
  tr: "Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin.",
  en: "Discard this document and upload the file again.",
};

const openRow = (page: Page, id: string) => page.locator(`li:has(> button[data-row="${id}"])`);

/** A recorded invoice and, uploaded after it, its duplicate. */
async function pair(page: Page) {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const holder = openedDocumentId(page);
  await upload(page, "fatura-mukerrer.pdf");
  const twin = openedDocumentId(page);
  await backToDesk(page);
  return { holder, twin };
}

/** The open row's sentences in both languages. */
async function says(page: Page, id: string, lines: Record<"tr" | "en", string[]>) {
  await page.goto(`/?doc=${id}`);
  for (const lang of ["tr", "en"] as const) {
    await switchLanguage(page, lang);
    for (const line of lines[lang]) {
      await expect(openRow(page, id).getByText(line, { exact: true })).toBeVisible();
    }
  }
  await switchLanguage(page, "tr");
}

async function tokenOf(page: Page, id: string) {
  const res = await page.request.post(`/documents/${id}/submit`);
  const { approvalLink } = (await res.json()) as { approvalLink: string };
  return new URL(approvalLink, page.url()).pathname.split("/").at(-1) ?? "";
}

test("a live recorded document: the same tax id and invoice no, on the row and full screen", async ({
  page,
}) => {
  const { twin } = await pair(page);
  const lines = {
    tr: ["Aynı VKN ve fatura no kayıtlı."],
    en: ["The same tax ID and invoice no are on record."],
  };
  await says(page, twin, lines);
  await expect(group(page, tr.desk.board.groups.quarantine)).toBeVisible();

  for (const lang of ["tr", "en"] as const) {
    await page.goto(`/?doc=${twin}&open=1`);
    await switchLanguage(page, lang);
    const pane = page.getByRole("region", { name: DICTIONARIES[lang].desk.paneLabel });
    const gate = pane.getByRole("region", { name: DICTIONARIES[lang].documents.pane.gate });
    await expect(gate.getByText(lines[lang][0] ?? "", { exact: true })).toBeVisible();
  }
});

const RELEASE: {
  status: string;
  act: (page: Page, holder: string) => Promise<void>;
  tr: string;
  en: string;
}[] = [
  {
    status: "REJECTED",
    act: async (page, holder) => {
      const token = await tokenOf(page, holder);
      expect((await page.request.post(`/approvals/${token}/reject`)).status()).toBe(200);
    },
    tr: "Kayıtlı belge reddedildi.",
    en: "The recorded document was rejected.",
  },
  {
    status: "DISCARDED",
    act: async (page, holder) => {
      expect((await page.request.post(`/documents/${holder}/discard`)).status()).toBe(200);
    },
    tr: "Kayıtlı belge elden çıkarıldı.",
    en: "The recorded document was discarded.",
  },
  {
    status: "REVERSED",
    act: async (page, holder) => {
      const token = await tokenOf(page, holder);
      expect((await page.request.post(`/approvals/${token}/approve`)).status()).toBe(200);
      const context = await page.context().browser()?.newContext();
      if (!context) throw new Error("no browser");
      const finance = await context.newPage();
      await login(finance, E2E_FINANCE);
      const res = await finance.request.post(`/documents/${holder}/reverse`, {
        data: { reason: "Yanlış dönem" },
      });
      expect(res.status()).toBe(200);
      await context.close();
    },
    tr: "Kayıtlı belgenin ters kaydı yapıldı.",
    en: "The recorded document was reversed.",
  },
];

for (const release of RELEASE) {
  test(`a ${release.status} recorded document: the duplicate cannot be corrected`, async ({
    page,
  }) => {
    const { holder, twin } = await pair(page);
    await release.act(page, holder);
    await says(page, twin, { tr: [release.tr, AGAIN.tr], en: [release.en, AGAIN.en] });
    await expect(group(page, tr.desk.board.groups.uncorrectable)).toContainText(release.tr);
  });
}

/** What no short E2E path produces: the Desk answer with the record changed. */
test("the same file, the ETTN and a record that cannot be found", async ({ page }) => {
  const { twin } = await pair(page);
  let patch: Partial<DeskRow> = {};
  await page.route("**/desk", async (route) => {
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({
      json: rows.map((r) =>
        r.id === twin
          ? {
              ...r,
              ...patch,
              registeredDocument:
                patch.registeredDocument === undefined
                  ? r.registeredDocument
                  : patch.registeredDocument,
            }
          : r,
      ),
    });
  });
  const held = (key: "FILE" | "ETTN"): Partial<DeskRow> => ({
    registeredDocument: {
      id: "00000000-0000-4000-8000-000000000001",
      status: "POSTED",
      invoiceDate: null,
      key,
    },
  });

  patch = held("FILE");
  await says(page, twin, {
    tr: ["Aynı dosya kayıtlı bir belgede. Bu belge yalnız elden çıkarılır."],
    en: ["The same file belongs to a recorded document. This one can only be discarded."],
  });
  patch = held("ETTN");
  await says(page, twin, {
    tr: ["Aynı ETTN kayıtlı."],
    en: ["The same ETTN is on record."],
  });
  patch = { registeredDocument: null };
  await says(page, twin, {
    tr: ["Kayıtlı belge bulunamadı."],
    en: ["The recorded document could not be found."],
  });
  // A PDF may still be corrected; only an e-Fatura is told it can only be discarded.
  await expect(openRow(page, twin)).not.toContainText("yalnız elden çıkarılır");
  patch = { registeredDocument: null, source: "EINVOICE_XML" };
  await says(page, twin, {
    tr: ["Kayıtlı belge bulunamadı.", "Bu belge yalnız elden çıkarılır."],
    en: ["The recorded document could not be found.", "This document can only be discarded."],
  });
});

// Slice 27 (AC27.2–AC27.4, AC27.9, ADR-0028 §3, §5): the invoice's own pane on the approver's page.
// The browser of these tests has no PDF viewer, so a PDF shows its fallback; a real one is seen in
// the live check. The words are spelled out on purpose, not read from the dictionary.
import type { ApprovalView } from "../src/client/api";
import {
  button,
  confirm,
  DECISION_REQUEST,
  FILE_REQUEST,
  fontsReady,
  GAD,
  heading,
  KIT,
  LINK,
  NO_ANSWER,
  NOW,
  openStub,
  PKT,
  PNG,
  pane,
  picture,
  region,
  says,
  showLink,
  TGS,
} from "./support/approval-view";
import { expect, type Page, test } from "./support/test";

const HREF = `/documents/${KIT.documentId}/file?approval=${LINK.split("/").at(-1)}`;

/** Counts the requests for the file and answers each with a picture. */
async function countFiles(page: Page) {
  const asked: string[] = [];
  await page.route(FILE_REQUEST, async (route) => {
    asked.push(route.request().url());
    await picture(route);
  });
  return asked;
}

const purged = (view: ApprovalView): ApprovalView => ({
  ...view,
  file: view.file && { ...view.file, purged: true },
});

for (const [name, view, tr, en, source] of [
  [
    "never stored (BHY 12)",
    GAD,
    "Bu belgenin dosyası saklanmadı.",
    "No file was stored for this document.",
    "PDF",
  ],
  [
    "removed",
    purged(PNG),
    "Saklama süresi dolduğu için dosya kaldırıldı.",
    "The file was removed because its retention period ended.",
    "PNG",
  ],
] as const) {
  test(`AC27.2: a file ${name} leaves one sentence and is never asked for`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const asked = await countFiles(page);
    await openStub(page, view);
    const title = page.locator(".sv-ap-items-title");
    await expect(title).toHaveText(`Kalemler${tr}`);
    await expect(pane(page)).toHaveCount(0);
    await expect(region(page).locator("object, img, iframe, a")).toHaveCount(0);
    await expect(region(page).locator("dd").last()).toHaveText(source);
    await page.getByRole("button", { name: "English" }).click();
    await expect(title).toHaveText(`Line items${en}`);
    expect(asked).toEqual([]);
  });
}

for (const [name, view, info] of [
  ["a PDF", TGS, "PDF · 240 KB"],
  ["a picture", PNG, "PNG · 1,5 MB"],
] as const) {
  test(`ADR-0028 §5: ${name} opens with the page from 1200 px on, not below`, async ({ page }) => {
    await page.route(FILE_REQUEST, picture);
    await page.setViewportSize({ width: 1200, height: 900 });
    await openStub(page, view);
    await expect(pane(page).getByRole("heading", { name: "Fatura" })).toBeVisible();
    await expect(pane(page).locator(".sv-ap-pane-title")).toHaveText(`Fatura${info}Kapat`);
    await expect(showLink(page)).toHaveCount(0);
    // Opened by the page, not by the reader: the focus stays at the top.
    await expect(page.locator("body")).toBeFocused();

    await page.setViewportSize({ width: 1199, height: 900 });
    await openStub(page, view);
    await expect(showLink(page)).toBeVisible();
    await expect(pane(page)).toHaveCount(0);
  });
}

test("the invoice opens under the decision below 1200 px, and the focus goes with it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.route(FILE_REQUEST, picture);
  await openStub(page, PNG);
  await showLink(page).click();
  await expect(pane(page)).toBeFocused();
  await expect(showLink(page)).toHaveCount(0);
  await fontsReady(page);
  const [top, view, body] = await Promise.all(
    [".sv-ap-top", ".sv-ap-pane", ".sv-ap-body"].map((s) => page.locator(s).boundingBox()),
  );
  expect(view?.y).toBe((top?.y ?? 0) + (top?.height ?? 0));
  expect(body?.y).toBe((view?.y ?? 0) + (view?.height ?? 0));
  expect(view?.width).toBe(1024);

  await button(page, "Kapat").click();
  await expect(pane(page)).toHaveCount(0);
  await expect(showLink(page)).toBeFocused();
});

test("from 1200 px on it stands beside everything; Kapat gives its column back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(FILE_REQUEST, picture);
  await openStub(page, PNG);
  const boxOf = async (selector: string) => {
    await fontsReady(page);
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} is not laid out`);
    return box;
  };
  const [top, view, body] = [
    await boxOf(".sv-ap-top"),
    await boxOf(".sv-ap-pane"),
    await boxOf(".sv-ap-body"),
  ];
  expect(view.y).toBe(top.y);
  expect(view.x).toBe(top.x + top.width);
  expect(body.width).toBe(top.width);
  expect(view.x + view.width).toBe(1440);
  expect(view.y + view.height).toBeGreaterThanOrEqual(900);

  await button(page, "Kapat").click();
  await expect(showLink(page)).toBeFocused();
  expect((await boxOf(".sv-ap-top")).width).toBe(1440);
  // The link ends where the items' table does, not at the page's edge.
  const [link, table] = [await boxOf(".sv-link"), await boxOf(".sv-ap-table--items")];
  expect(link.x + link.width).toBeCloseTo(table.x + table.width, 0);
  await showLink(page).click();
  await expect(pane(page)).toBeFocused();
});

test("AC27.4: a picture fits the pane's width; a failed one offers one more try", async ({
  page,
}) => {
  await page.route(FILE_REQUEST, (route) => route.fulfill({ status: 500, body: "" }));
  for (const width of [1440, 1024, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await openStub(page, PNG);
    if (width < 1200) await showLink(page).click();
    await expect(pane(page).getByRole("alert")).toHaveText("Fatura alınamadı.");
    await expect(pane(page).locator("img")).toHaveCount(0);
    // The rest of the page goes on working; on the phone it is behind the viewer.
    if (width < 768) await button(page, "Kapat").click();
    await expect(button(page, "Onayla")).toBeEnabled();
    if (width < 768) await showLink(page).click();

    await page.unroute(FILE_REQUEST);
    await page.route(FILE_REQUEST, picture);
    await pane(page).getByRole("button", { name: "Yeniden dene" }).click();
    await expect(pane(page)).toBeFocused();
    const image = pane(page).getByRole("img", { name: "Fatura görüntüsü: TGS2026000000618.png" });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("src", HREF);
    const fits = await image.evaluate((node) => {
      const frame = node.parentElement as HTMLElement;
      return {
        sideways: frame.scrollWidth - frame.clientWidth,
        ratio: node.clientHeight / node.clientWidth,
      };
    });
    expect(fits.sideways).toBe(0);
    expect(fits.ratio).toBeCloseTo(1754 / 1240, 1);
    await page.unroute(FILE_REQUEST);
    await page.route(FILE_REQUEST, (route) => route.fulfill({ status: 500, body: "" }));
  }
});

test("AC27.4: a browser without a PDF viewer says so and offers a new tab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStub(page, TGS);
  await expect(pane(page).locator("object")).toHaveAttribute("data", HREF);
  await expect(pane(page).getByText("Tarayıcı bu PDF'i burada gösteremiyor.")).toBeVisible();
  const link = pane(page).getByRole("link", { name: "Yeni sekmede aç", exact: true });
  await expect(link).toHaveAttribute("href", `${HREF}&lang=tr`);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(pane(page).getByRole("button")).toHaveText(["Kapat"]);
});

test("AC27.4: with a viewer the fallback means the PDF did not come; the try asks again", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => true }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStub(page, TGS);
  await expect(pane(page).getByText("Fatura alınamadı.")).toBeVisible();
  await expect(pane(page).getByRole("link")).toHaveCount(0);
  const first = await pane(page).locator("object").elementHandle();
  await pane(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(pane(page)).toBeFocused();
  // A new object is a new request; the old one is off the page.
  expect(await first?.evaluate((node) => node.isConnected)).toBe(false);
  await expect(pane(page).locator("object")).toHaveAttribute("data", HREF);
});

test("AC27.3, AC27.4: an e-Fatura opens as its stored fields, TR and EN, and only downloads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const asked = await countFiles(page);
  await openStub(page, { ...KIT, withheldVatMinor: 100_000, payableMinor: 17_127_254 });
  await expect(pane(page)).toHaveCount(0);
  await showLink(page).click();
  await expect(pane(page).locator(".sv-ap-pane-title")).toHaveText("Faturae-FaturaKapat");
  await expect(pane(page).getByRole("note").locator("p")).toHaveText([
    "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin.",
    "Savak bu süreyi izlemez.",
  ]);
  const rows = pane(page).locator("dl > div");
  await expect(rows).toHaveText([
    `Tedarikçi${KIT.supplierName} · 5230917468`,
    "Fatura noKIT2026000000039",
    "Fatura tarihi14.12.2026",
    "ETTN7c1e5a90-4b2d-4f38-9a67-d2b81f03c6e4",
    "Net (bütçe esası)143.560,45",
    "KDV28.712,09",
    "KDV dahil toplam172.272,54",
    "Ödenecek171.272,54",
  ]);
  const raw = pane(page).getByRole("link");
  await expect(raw).toHaveText("Ham XML'i indir");
  await expect(raw).toHaveAttribute("href", HREF);
  await expect(raw).toHaveAttribute("download", "KIT2026000000039.xml");
  await expect(page.locator("iframe, object, img")).toHaveCount(0);
  expect(asked).toEqual([]);

  await page.getByRole("button", { name: "English" }).click();
  await expect(pane(page).locator(".sv-ap-pane-title")).toHaveText("Invoicee-InvoiceClose");
  await expect(rows.nth(6)).toHaveText("Total incl. VAT172,272.54");
  await expect(pane(page).getByRole("note").locator("p").nth(1)).toHaveText(
    "Savak does not track this deadline.",
  );
});

test("a TEMELFATURA without withholding has no warning and no payable in the pane", async ({
  page,
}) => {
  await openStub(page, { ...KIT, einvoiceProfile: "TEMELFATURA" });
  await showLink(page).click();
  await expect(pane(page).locator("dl > div")).toHaveCount(7);
  await expect(pane(page).getByRole("note")).toHaveCount(0);
});

test("C-10: an unanswered decision keeps the invoice open past the window; Vazgeç closes it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.clock.install({ time: NOW });
  await openStub(page, { ...PKT, expiresAt: KIT.expiresAt }, "own");
  await page.route(DECISION_REQUEST, (route) => route.abort());
  await showLink(page).click();
  await button(page, "Reddet").click();
  await button(page, "Reddet").click();
  await expect(says(page, NO_ANSWER)).toBeVisible();
  await page.clock.fastForward("05:13:00");
  await expect(region(page).getByText(/dk kaldı$/)).toBeHidden();
  await expect(confirm(page)).toBeVisible();
  await expect(pane(page)).toBeVisible();
  await button(page, "Vazgeç").click();
  await expect(pane(page)).toHaveCount(0);
  await expect(showLink(page)).toHaveCount(0);
});

test("the receipt and the dead link have no way to the invoice", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [answer, title] of [
    [{ json: { status: "POSTED", decidedAt: NOW.toISOString() } }, "Karar kaydedildi"],
    [{ status: 410, json: { error: "TOKEN_GONE" } }, "Link geçersiz"],
  ] as const) {
    await openStub(page, TGS);
    await expect(pane(page)).toBeVisible();
    await page.unroute(DECISION_REQUEST);
    await page.route(DECISION_REQUEST, (route) => route.fulfill(answer));
    await button(page, "Onayla").click();
    await button(page, "Onayla").click();
    await expect(heading(page, title)).toBeVisible();
    await expect(pane(page)).toHaveCount(0);
    await expect(region(page).locator("object, a, button")).toHaveCount(0);
  }
});

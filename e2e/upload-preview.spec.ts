import { E2E_OPERATOR } from "../playwright.config";
import { demoPng } from "../src/db/demo-files";
import { insertFilelessDocument, markFilePurged, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  correctAndSave,
  decide,
  discardOpen,
  expectStatus,
  freshPdf,
  list,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

/** Every console line the page logs about a blocked resource (CSP) or failed load. */
function cspErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (/Content.Security.Policy|Refused to/i.test(m.text())) errors.push(m.text());
  });
  return errors;
}

const preview = (scope: ReturnType<typeof sheet>) =>
  scope.getByRole("region", {
    name: new RegExp(`^${tr.documents.preview.title} (PDF|PNG|JPEG) ·`),
  });

/** The invoice and the read fields share a row (side by side) or stack (preview on top). */
async function layout(page: Page, view: string, content: string) {
  const a = await page.locator(view).boundingBox();
  const b = await page.locator(content).boundingBox();
  if (!a || !b) throw new Error("preview or content not laid out");
  if (a.x + a.width <= b.x + 1 && Math.abs(a.y - b.y) < 40) return "side";
  if (a.y + a.height <= b.y + 1) return "stacked";
  return "other";
}

test("AC9.1/AC9.5: a real PDF is shown next to what was read, with locked-down headers", async ({
  page,
}) => {
  const errors = cspErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  const view = preview(sheet(page));
  const object = view.locator(`object[data="/documents/${id}/file"]`);
  await expect(object).toHaveAttribute("type", "application/pdf");
  await expect(view).toContainText("PDF ·");
  expect(await layout(page, ".pn-body .fp-view", ".pn-body .fp-content")).toBe("side");

  const res = await page.request.get(`/documents/${id}/file`);
  expect(res.status()).toBe(200);
  expect(res.headers()).toMatchObject({
    "content-type": "application/pdf",
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store",
    "content-disposition": `inline; filename="${id}.pdf"`,
  });
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // The document is full screen now: at 800 px it is too narrow for two halves.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect
    .poll(() => layout(page, ".pn-body .fp-view", ".pn-body .fp-content"))
    .toBe("stacked");
  expect(errors).toEqual([]);
});

test("AC9.1: a PNG is sniffed and shown as an image", async ({ page }) => {
  const errors = cspErrors(page);
  await login(page, E2E_OPERATOR);
  const name = "makbuz.png";
  const png = {
    name,
    mimeType: "image/png",
    buffer: Buffer.from(demoPng(`${name} ${Date.now()}`)),
  };
  await upload(page, name, "Operations", png);
  const img = preview(sheet(page)).getByRole("img", { name: tr.documents.preview.imageAlt(name) });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(1);
  expect(errors).toEqual([]);
});

test("AC9.3/AC9.4: the same file is refused while live, opens the holder, and is accepted after discard", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const file = freshPdf("fatura-onay.pdf");
  await upload(page, file.name, "Operations", file);
  const holder = openedDocumentId(page);
  await page.goto("/");

  await page.getByRole("button", { name: tr.common.actions.openUpload.label }).click();
  const form = page.getByRole("form", { name: tr.documents.upload.title });
  await form.getByLabel(tr.documents.upload.file).setInputFiles(file);
  await form.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
  await expect(form.getByRole("alert")).toContainText(tr.labels.errors.DUPLICATE_FILE.what);
  await form.getByRole("link", { name: tr.documents.upload.openExisting }).click();
  await expect.poll(() => openedDocumentId(page)).toBe(holder);
  // Its row opens on the list; the document itself is one step further.
  await list(page).getByRole("link", { name: tr.desk.board.open }).click();
  await expectStatus(sheet(page), "EXTRACTED");

  await discardOpen(page);
  await upload(page, file.name, "Operations", file);
  expect(openedDocumentId(page)).not.toBe(holder);
  await expectStatus(sheet(page), "EXTRACTED");
});

test("AC9.2: a text file named .pdf is refused before any reading", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await page.getByRole("button", { name: tr.common.actions.openUpload.label }).click();
  const form = page.getByRole("form", { name: tr.documents.upload.title });
  await form.getByLabel(tr.documents.upload.file).setInputFiles({
    name: "sahte.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>not an invoice</html>"),
  });
  await form.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
  await expect(form.getByRole("alert")).toContainText(tr.labels.errors.UNSUPPORTED_FILE_TYPE.what);
});

test("AC9.5: the approver sees the invoice beside the decision; after it the file link is gone", async ({
  page,
  browser,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  await correctAndSave(page, tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor), "50,00");
  await expectStatus(sheet(page), "EXTRACTED");
  const id = openedDocumentId(page);
  const link = await submitForApproval(page);
  const token = new URL(link).pathname.split("/").pop() as string;

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const approver = await ctx.newPage();
  const errors = cspErrors(approver);
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  const href = `/documents/${id}/file?approval=${token}`;
  await expect(approval.locator(`object[data="${href}"]`)).toBeAttached();
  expect(await layout(approver, ".sv-ap-top", ".sv-ap-pane")).toBe("side");
  expect((await approver.request.get(href)).status()).toBe(200);

  await decide(approver, "approve");
  expect((await approver.request.get(href)).status()).toBe(410);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("AC20.8: a discarded document whose file was marked says so, asks for nothing, and the file uploads again", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const file = freshPdf("saklama-suresi.pdf");
  await upload(page, file.name, "Operations", file);
  await discardOpen(page);
  const id = openedDocumentId(page);
  await markFilePurged(id);
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(`/documents/${id}/file`)) asked.push(r.url());
  });
  await openDocument(page, id);
  await page.reload();
  await expect(sheet(page)).toContainText(tr.documents.preview.purged);
  await expect(sheet(page).locator("object, .fp-frame img")).toHaveCount(0);
  expect(asked).toEqual([]);
  expect((await page.request.get(`/documents/${id}/file`)).status()).toBe(410);

  await upload(page, file.name, "Operations", file);
  expect(openedDocumentId(page)).not.toBe(id);
  await expect(preview(sheet(page))).toBeVisible();
});

test("a document from before file storage says so and never asks for a file", async ({ page }) => {
  const id = await insertFilelessDocument("eski-belge.pdf");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/documents\/[^/]+\/file/.test(r.url())) asked.push(r.url());
  });
  await login(page, E2E_OPERATOR);
  await openDocument(page, id);
  await expect(sheet(page)).toContainText(tr.documents.preview.missing);
  await expect(sheet(page).locator("object, .fp-frame img")).toHaveCount(0);
  expect(asked).toEqual([]);
});

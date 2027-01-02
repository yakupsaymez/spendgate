/** Slice 29: what a row and its open state say about a document that waits, expired or closed. */
import { E2E_OPERATOR } from "../playwright.config";
import { formatMinor } from "../src/client/format/money";
import type { DeskRow } from "../src/contracts/desk";
import { expirePendingApproval, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  backToDesk,
  correctAndSave,
  deskRow,
  group,
  groupHead,
  list,
  login,
  openedDocumentId,
  tr,
  upload,
} from "./support/ui";

const b = tr.desk.board;
const d = tr.desk.detail;

test.beforeEach(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

/** Submits the selected document and returns its approval token. */
async function submit(page: Page) {
  const res = await page.request.post(`/documents/${openedDocumentId(page)}/submit`);
  const { approvalLink } = (await res.json()) as { approvalLink: string };
  return new URL(approvalLink, page.url()).pathname.split("/").at(-1) ?? "";
}

/** The Desk answer with one row changed, for what no short E2E path can produce. */
const change = (page: Page, id: string, patch: Partial<DeskRow>) =>
  page.route("**/desk", async (route) => {
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({ json: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  });

test("a corrected document in approval: recipient, the count note and the corrected fields", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  await correctAndSave(page, tr.labels.fields.line(2, tr.labels.lineColumns.vatMinor), "50,00");
  await backToDesk(page);
  const id = openedDocumentId(page);
  await expect(list(page)).toContainText(d.corrected(1));
  await expect(list(page)).toContainText(d.checks(7, 7));
  await submit(page);

  await change(page, id, { einvoiceProfile: "TICARIFATURA" });
  await page.goto(`/?doc=${id}`);
  const pending = group(page, b.groups.pending);
  await expect(deskRow(page, id)).toContainText(b.commercial);
  await expect(pending).toContainText(d.counts);
  await expect(pending).toContainText(new RegExp(`${b.roles.PRIMARY} · \\S+@\\S+`));
  await expect(pending).toContainText(tr.documents.einvoice.ticari.answer);
  await expect(pending).toContainText(tr.documents.einvoice.ticari.untracked);
});

test("what waits to be submitted is counted and added up; a shut group says its total", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-onay.pdf");
  await backToDesk(page);
  const rows = (await (await page.request.get("/desk")).json()) as DeskRow[];
  const total = formatMinor(
    rows.reduce((sum, r) => sum + (r.netMinor ?? 0), 0),
    "tr",
  );
  await expect(list(page)).toContainText(`${b.toSubmit(2)} · ${total}`);
  // The open group of the operator's own work carries no total; shut, it does.
  const head = groupHead(page, b.groups.gatePassed);
  await expect(head).not.toContainText(total);
  await head.click();
  await expect(head).toContainText(total);
});

test("an expired approval says when it ended, with the Turkish suffix", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  const token = await submit(page);
  await expirePendingApproval(id);
  await page.request.get(`/approvals/${token}`);

  await page.goto(`/?doc=${id}`);
  await expect(deskRow(page, id)).toContainText(b.verbs.resubmit);
  await expect(group(page, b.groups.expired)).toContainText(
    /Onay süresi \d\d\.\d\d \d\d:\d\d'[dt][ae] doldu\./,
  );
});

test("posted, reversed and rejected: who decided, and what that means", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const posted = openedDocumentId(page);
  expect((await page.request.post(`/approvals/${await submit(page)}/approve`)).status()).toBe(200);
  await upload(page, "fatura-tutarli.pdf");
  const rejected = openedDocumentId(page);
  expect((await page.request.post(`/approvals/${await submit(page)}/reject`)).status()).toBe(200);

  await page.goto(`/?doc=${posted}`);
  await expect(deskRow(page, posted)).toContainText(b.roles.PRIMARY);
  await expect(group(page, b.groups.posted)).toContainText(d.posted);
  await groupHead(page, b.groups.rejected).click();
  await deskRow(page, rejected).click();
  await expect(group(page, b.groups.rejected)).toContainText(d.rejected);

  const now = new Date().toISOString();
  await change(page, posted, {
    status: "REVERSED",
    closing: {
      closedAt: now,
      decidedAt: now,
      decidedByRole: "PRIMARY",
      reversalReason: "Yanlış dönem",
    },
  });
  await page.goto(`/?doc=${posted}`);
  await expect(deskRow(page, posted)).toContainText(`Yanlış dönem · ${b.finance}`);
  await expect(group(page, b.groups.reversed)).toContainText(/Deftere işlenme: \d\d\.\d\d/);
  await expect(group(page, b.groups.reversed)).toContainText(d.kept);
});

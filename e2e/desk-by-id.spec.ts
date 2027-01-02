/** Slice 29 (ADR-0026 §2): a document the Desk answer does not carry opens by its address. */
import { E2E_OPERATOR } from "../playwright.config";
import type { DeskRow } from "../src/contracts/desk";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { backToDesk, expectStatus, login, openedDocumentId, sheet, tr, upload } from "./support/ui";

const full = tr.desk.full;
const MISSING = "00000000-0000-4000-8000-000000000000";

test.beforeEach(resetDocuments);

/** The Desk answers without `id`, as it does for a document closed long ago. */
const leaveOut = (page: Page, id: string) =>
  page.route("**/desk", async (route) => {
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({ json: rows.filter((r) => r.id !== id) });
  });

test("an approved document the list does not carry opens full screen, read only", async ({
  page,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  const submitted = await page.request.post(`/documents/${id}/submit`);
  const { approvalLink } = (await submitted.json()) as { approvalLink: string };
  const token = new URL(approvalLink, page.url()).pathname.split("/").at(-1);
  expect((await page.request.post(`/approvals/${token}/approve`)).status()).toBe(200);
  await leaveOut(page, id);

  await page.goto(`/?doc=${id}`);
  await expectStatus(sheet(page), "POSTED");
  await expect(sheet(page)).toContainText("DMO2026000000010");
  await expect(sheet(page)).toContainText("Operations");
  await expect(sheet(page).getByRole("group", { name: tr.desk.head.actions })).toHaveCount(0);
  await expect(sheet(page).getByRole("button", { name: tr.common.actions.next.label })).toHaveCount(
    0,
  );
  await backToDesk(page);
  expect(openedDocumentId(page)).toBe("");
  await expect(page.locator("#main")).toBeFocused();
});

test("an open document read by id can only be read until its row arrives", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  let asked = 0;
  await page.route("**/desk", async (route) => {
    asked += 1;
    const rows = (await (await route.fetch()).json()) as DeskRow[];
    await route.fulfill({ json: rows.filter((r) => r.id !== id) });
  });
  await page.goto(`/?doc=${id}`);
  await expectStatus(sheet(page), "EXTRACTED");
  await expect(sheet(page).getByRole("group", { name: tr.desk.head.actions })).toHaveCount(0);
  await page.keyboard.press("s");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The list is old: it is asked for once more, and only once.
  await expect.poll(() => asked).toBe(2);
});

test("an unknown id says so; a failed read offers to try again, in TR and EN", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  let reads = 0;
  page.on("request", (r) => {
    if (r.url().includes("/documents/")) reads += 1;
  });
  await page.goto("/?doc=not-an-id");
  await expect(sheet(page)).toContainText(full.missing);
  expect(reads).toBe(0);

  await page.goto(`/?doc=${MISSING}`);
  await expect(sheet(page)).toContainText(full.missing);
  expect(reads).toBe(1);

  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  await leaveOut(page, id);
  const detail = `**/documents/${id}`;
  await page.route(detail, (route) => route.abort());
  await page.goto(`/?doc=${id}`);
  await expect(sheet(page).getByRole("alert")).toHaveText(tr.desk.detail.notLoaded);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("alert")).toHaveText("The document could not be loaded.");
  await page.unroute(detail);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#pn-h")).toBeVisible();

  await page.goto(`/?doc=${MISSING}`);
  await expect(page.getByText("This document is not on the Desk.")).toBeVisible();
});

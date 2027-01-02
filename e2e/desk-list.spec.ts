/** Slice 29 (AC29.1, AC29.10, AC29.15): three sections of grouped rows; a row opens in place. */
import { E2E_OPERATOR } from "../playwright.config";
import {
  archiveDepartment,
  insertFilelessDocument,
  markFilePurged,
  openDepartment,
  openEnvelope,
  resetDocuments,
} from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  asked,
  backToDesk,
  deskRow,
  discardOpen,
  group,
  groupHead,
  list,
  login,
  openedDocumentId,
  sheet,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

const b = tr.desk.board;
const d = tr.desk.detail;

test.beforeEach(resetDocuments);

const rowIds = (page: Page) =>
  list(page)
    .locator("button[data-row]")
    .evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.row ?? ""));

test("AC29.1: a group shows five rows of nine; the open row leaves the box and keeps the focus", async ({
  page,
}) => {
  for (let i = 1; i <= 9; i++) await insertFilelessDocument(`eski-${i}.pdf`);
  await login(page, E2E_OPERATOR);

  const name = b.groups.uncorrectable;
  const dead = group(page, name);
  const box = dead.getByRole("list", { name: b.scrollBox(name) });
  await expect(box.getByRole("button")).toHaveCount(9);
  await expect(dead).toContainText(b.shownOf(9));
  expect((await box.boundingBox())?.height).toBe(5 * 55);

  const ids = await rowIds(page);
  const third = deskRow(page, ids[2] ?? "");
  await third.click();
  await expect(third).toHaveAttribute("aria-expanded", "true");
  await expect(third).toBeFocused();
  // Two rows above it, two below: four beside the open one.
  await expect(box).toHaveCount(2);
  await expect(box.first().getByRole("button")).toHaveCount(2);
  expect((await box.first().boundingBox())?.height).toBe(2 * 55);
  expect((await box.last().boundingBox())?.height).toBe(2 * 55);
  await expect(box.locator(`[data-row="${ids[2]}"]`)).toHaveCount(0);
  await expect(dead).not.toContainText(b.shownOf(9));
  expect(await rowIds(page)).toEqual(ids);

  await page.keyboard.press("Escape");
  await expect(third).toHaveAttribute("aria-expanded", "false");
  await expect(third).toBeFocused();
  await expect(dead).toContainText(b.shownOf(9));

  await third.click();
  await third.click();
  await expect(third).toHaveAttribute("aria-expanded", "false");
  await expect(third).toBeFocused();

  // Closing the group closes its open row too.
  await third.click();
  await groupHead(page, name).click();
  await expect(groupHead(page, name)).toHaveAttribute("aria-expanded", "false");
  await expect(dead.getByRole("button")).toHaveCount(1);
  expect(openedDocumentId(page)).toBe("");
});

test("a row says its job and its way into the full screen leads to the correction form", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);

  const row = deskRow(page, id);
  await expect(row).toBeFocused();
  await expect(row).toContainText(b.verbs.correct);
  await expect(row).toContainText("Operations");
  await expect(group(page, b.groups.quarantine)).toContainText(
    tr.labels.reason.ARITHMETIC_MISMATCH.label,
  );
  await list(page).getByRole("link", { name: b.open }).click();
  await expect(
    sheet(page).getByRole("button", { name: tr.common.actions.save.label }),
  ).toBeVisible();
  await expect(page.locator("#pn-h")).toBeFocused();
  // The browser's back leads to the list with the row still open.
  await page.goBack();
  await expect(row).toHaveAttribute("aria-expanded", "true");

  await switchLanguage(page, "en");
  await expect(row).toContainText("Correct");
  await expect(page.getByRole("link", { name: "Open document" })).toBeVisible();
});

test("what closed today says the clock, under its group; a purged file is named", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  await discardOpen(page);
  await markFilePurged(id);
  await page.goto("/");

  // Under Bugün the closed groups come open.
  const head = groupHead(page, b.groups.discarded);
  await expect(head).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, id)).toContainText(/bugün \d\d:\d\d/);
  await expect(deskRow(page, id)).toContainText(b.byOperator);

  // The detail request is held, then cut: the row stays open and says so in that place only.
  let cut = () => {};
  const held = new Promise<void>((resolve) => {
    cut = resolve;
  });
  const detail = `**/documents/${id}`;
  await page.route(detail, async (route) => {
    await held;
    await route.abort();
  });
  await deskRow(page, id).click();
  await expect(list(page)).toContainText(d.loading);
  await expect(list(page).getByRole("link", { name: b.open })).toBeVisible();
  cut();
  await expect(list(page).getByRole("alert")).toHaveText(d.notLoaded);
  await page.unroute(detail);
  await list(page).getByRole("button", { name: d.retry }).click();
  await expect(list(page)).toContainText(d.purged);
  await expect(deskRow(page, id)).toBeFocused();
});

test("AC29.10: an archived department is marked on the row, in the correction list and history", async ({
  page,
}) => {
  await openDepartment("Kapanacak", "kapanacak@test.local");
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-kdv-hatali.pdf", "Kapanacak");
  const id = openedDocumentId(page);
  await archiveDepartment("Kapanacak");
  await page.reload();
  const marked = tr.admin.archivedName("Kapanacak");

  await sheet(page).locator("summary").filter({ hasText: tr.documents.correction.other }).click();
  await sheet(page).getByLabel(tr.labels.fields.departmentId).selectOption({ label: "Operations" });
  await sheet(page).getByRole("button", { name: tr.common.actions.save.label }).click();
  const fixes = sheet(page).getByRole("region", { name: tr.documents.fixes.title });
  await expect(fixes).toContainText(marked);
  await expect(sheet(page).getByRole("region", { name: tr.documents.pane.history })).toContainText(
    marked,
  );

  await upload(page, "fatura-tutarli.pdf");
  await openDepartment("Kapanacak", "kapanacak@test.local");
  // The upload form's department list is cached: ask for it anew.
  await page.reload();
  await upload(page, "fatura-zaman-asimi.pdf", "Kapanacak");
  const dead = openedDocumentId(page);
  await archiveDepartment("Kapanacak");
  await page.goto("/");
  await groupHead(page, b.groups.uncorrectable).click();
  await expect(deskRow(page, dead)).toContainText(marked);
  await expect(deskRow(page, id)).not.toContainText(marked);
});

test("AC29.15: J and K walk the rows, Enter opens, N takes the next job, 1–5 do nothing", async ({
  page,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-onay.pdf");
  await page.goto("/?tab=closed");
  await expect(list(page).locator("button[data-row]")).toHaveCount(2);
  await expect(page.getByRole("tab")).toHaveCount(0);

  const ids = await rowIds(page);
  await page.locator("#main").focus();
  for (const key of ["1", "2", "3", "4", "5"]) await page.keyboard.press(key);
  await expect(list(page).locator('[aria-expanded="true"][data-row]')).toHaveCount(0);

  await page.keyboard.press("j");
  await expect(deskRow(page, ids[0] ?? "")).toBeFocused();
  await page.keyboard.press("j");
  await expect(deskRow(page, ids[1] ?? "")).toBeFocused();
  await page.keyboard.press("k");
  await expect(deskRow(page, ids[0] ?? "")).toBeFocused();
  expect(openedDocumentId(page)).toBe("");
  await page.keyboard.press("Enter");
  await expect(deskRow(page, ids[0] ?? "")).toHaveAttribute("aria-expanded", "true");

  // S on the focused row asks; cancelling gives the focus back to it.
  await page.keyboard.press("s");
  const question = asked(page, "submit");
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(deskRow(page, ids[0] ?? "")).toBeFocused();

  await page.keyboard.press("n");
  await expect(deskRow(page, ids[1] ?? "")).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, ids[1] ?? "")).toBeFocused();

  // ⌫ on the row: once discarded it moves to its group, and the next job opens.
  await page.keyboard.press("Backspace");
  await asked(page, "discard")
    .getByRole("button", { name: tr.desk.ask.discard.ok, exact: true })
    .click();
  await expect(group(page, b.groups.discarded).locator("button[data-row]")).toHaveCount(1);
  await expect(deskRow(page, ids[0] ?? "")).toHaveAttribute("aria-expanded", "true");
  await expect(deskRow(page, ids[0] ?? "")).toBeFocused();

  // A period that hides the document asked for gives way to it while it is open.
  await page.goto(`/?doc=${ids[0]}&p=2026-01`);
  await expect(deskRow(page, ids[0] ?? "")).toHaveAttribute("aria-expanded", "true");
  expect(new URL(page.url()).searchParams.get("p")).toBe("2026-01");
});

test("the counter and ‹ › walk the operator's own documents only", async ({ page }) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const pending = openedDocumentId(page);
  expect((await page.request.post(`/documents/${pending}/submit`)).status()).toBe(200);
  await upload(page, "fatura-tutarli.pdf");
  await upload(page, "fatura-kdv-hatali.pdf");
  const last = openedDocumentId(page);

  // Quarantine stands before "passed the gate", whatever was uploaded first.
  await expect(sheet(page)).toContainText(tr.desk.full.position(1, 2));
  const previous = sheet(page).getByRole("button", { name: tr.common.actions.previous.label });
  await expect(previous).toBeDisabled();
  await sheet(page).getByRole("button", { name: tr.common.actions.next.label }).click();
  await expect(sheet(page)).toContainText(tr.desk.full.position(2, 2));
  await expect(page.locator("#pn-h")).toBeFocused();
  await page.keyboard.press("k");
  await expect.poll(() => openedDocumentId(page)).toBe(last);

  await page.goto(`/?doc=${pending}&open=1`);
  await expect(sheet(page).getByTestId("sheet-status")).toBeVisible();
  await expect(previous).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(deskRow(page, pending)).toBeFocused();
});

test("a failed refresh keeps the list and says so above it", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  await backToDesk(page);
  await page.route("**/desk", (route) => route.fulfill({ status: 500, json: {} }));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(list(page).getByRole("alert")).toBeVisible();
  await expect(list(page).locator("button[data-row]")).toHaveCount(1);
});

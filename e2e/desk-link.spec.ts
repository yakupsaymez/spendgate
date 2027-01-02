/** Slice 29: the one-time approval link in the row, and what it holds shut until it is copied. */
import { E2E_OPERATOR } from "../playwright.config";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  accountButton,
  backToDesk,
  deskRow,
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
const band = tr.desk.band;

test.beforeEach(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

const block = (page: Page) => page.getByRole("region", { name: band.submitted });

/** Two passed documents; the second is submitted from its row. */
async function submitted(page: Page) {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf");
  const other = openedDocumentId(page);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await backToDesk(page);
  await list(page).getByRole("button", { name: tr.desk.ask.submit.open }).click();
  await page
    .getByRole("region", { name: tr.desk.ask.submit.question })
    .getByRole("button", { name: tr.desk.ask.submit.ok, exact: true })
    .click();
  await expect(block(page)).toBeVisible();
  return { id, other };
}

test("AC29.6: until the link is copied nothing leaves the row", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { id, other } = await submitted(page);
  const copy = block(page).getByRole("button", { name: tr.common.actions.copyLink.label });
  const close = block(page).getByRole("button", { name: tr.common.actions.close.label });
  const row = deskRow(page, id);
  await expect(copy).toBeFocused();
  await expect(close).toHaveAttribute("aria-disabled", "true");
  await expect(block(page)).toContainText(band.once);
  await expect(list(page).getByRole("link", { name: b.open })).toHaveCount(0);

  /** Each attempt leaves the link where it was and brings the focus back to its button. */
  const held = async (attempt: () => Promise<unknown>) => {
    await attempt();
    await expect(copy).toBeFocused();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await held(() => row.click());
  await held(() => deskRow(page, other).click());
  await expect(deskRow(page, other)).toHaveAttribute("aria-expanded", "false");
  await held(() => groupHead(page, b.groups.gatePassed).click());
  await expect(groupHead(page, b.groups.gatePassed)).toHaveAttribute("aria-expanded", "true");
  await held(() => page.keyboard.press("Escape"));
  await held(() => page.keyboard.press("ControlOrMeta+k"));
  await held(() =>
    page.getByRole("button", { name: new RegExp(`^${tr.desk.strip.find}`) }).click(),
  );
  await held(() => page.keyboard.press("n"));
  await held(() => page.keyboard.press("Shift+D"));
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();
  await held(() => page.keyboard.press("u"));
  await held(() => page.getByRole("button", { name: tr.common.actions.openUpload.label }).click());
  await expect(page.getByRole("form", { name: tr.documents.upload.title })).toHaveCount(0);
  const week = page.getByRole("button", { name: b.range.week });
  await held(() => week.click());
  await expect(week).toHaveAttribute("aria-pressed", "false");
  await held(async () => {
    await accountButton(page).click();
    await page.getByRole("button", { name: tr.common.actions.logout.label }).click();
  });
  // The browser's own back is undone too.
  await page.goBack();
  await expect(block(page)).toBeVisible();
  await expect.poll(() => openedDocumentId(page)).toBe(id);

  // The language is free.
  await switchLanguage(page, "en");
  await expect(page.getByRole("heading", { name: "Submitted for approval." })).toBeVisible();
  await switchLanguage(page, "tr");

  // Playwright refuses to click an aria-disabled control; a user can, and nothing closes.
  await close.dispatchEvent("click");
  await expect(copy).toBeFocused();

  await copy.click();
  await expect(close).toHaveAttribute("aria-disabled", "false");
  const field = block(page).getByRole("textbox", { name: band.linkLabel });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await field.inputValue());
  await close.click();
  await expect(block(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  await deskRow(page, id).click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
});

test("AC29.6: with the clipboard shut, copying by hand unlocks", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
  });
  await submitted(page);
  const close = block(page).getByRole("button", { name: tr.common.actions.close.label });
  await block(page).getByRole("button", { name: tr.common.actions.copyLink.label }).click();
  await expect(block(page)).toContainText(band.copyFailed);
  const field = block(page).getByRole("textbox", { name: band.linkLabel });
  await expect(field).toBeFocused();
  await expect(close).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("ControlOrMeta+c");
  await expect(close).toHaveAttribute("aria-disabled", "false");
  await expect(block(page)).not.toContainText(band.copyFailed);
  await close.click();
  await expect(block(page)).toHaveCount(0);
});

test("the full screen's Submit and Discard start the row's own question", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await sheet(page).getByRole("button", { name: tr.common.actions.discard.label }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
  const question = page.getByRole("region", { name: tr.desk.ask.discard.question });
  await expect(
    question.getByRole("button", { name: tr.common.actions.cancel.label }),
  ).toBeFocused();
});

import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import type { DeskRow } from "../src/contracts/desk";
import { failApprovalEmail, openEnvelope, resetDocuments, setBackupApprover } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  adminRow,
  announced,
  asked,
  deskRow,
  group,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  tr,
  upload,
} from "./support/ui";

const BACKUP = "backup-approver@test.local";
const d = tr.desk;
const roles = d.board.roles;

test.beforeEach(async () => {
  await resetDocuments();
  await setBackupApprover("Operations", null);
});
test.afterAll(() => setBackupApprover("Operations", null));

/** The link part of the row, named by what just happened. */
const block = (page: Page, title: string) => page.getByRole("region", { name: title });
const who = (role: string, email: string) => d.detail.recipient(role, email);
const field = (page: Page, title: string, role: string, email: string) =>
  block(page, title).getByRole("textbox", {
    name: `${d.band.linkLabel}: ${who(role, email)}`,
    exact: true,
  });
const primaryOf = async (page: Page, id: string) => {
  const rows = (await (await page.request.get("/desk")).json()) as DeskRow[];
  const targets = rows.find((r) => r.id === id)?.resendTargets ?? [];
  return targets.find((x) => x.role === "PRIMARY")?.recipient ?? "";
};

/** Submits from the full screen's button, which starts the row's question. */
async function submit(page: Page) {
  await sheet(page).getByRole("button", { name: tr.common.actions.submit.label }).click();
  await asked(page, "submit").getByRole("button", { name: d.ask.submit.ok, exact: true }).click();
  await expect(block(page, d.band.submitted)).toBeVisible();
}

/** Copies every link by its button, then closes (A2: never before). */
async function copyAllAndClose(page: Page, title: string, links: number) {
  const b = block(page, title);
  const close = b.getByRole("button", { name: tr.common.actions.close.label });
  const copy = b.getByRole("button", { name: tr.common.actions.copyLink.label });
  await expect(copy).toHaveCount(links);
  for (let left = links; left > 0; left--) {
    await expect(close).toHaveAttribute("aria-disabled", "true");
    await copy.first().click();
    await expect(copy).toHaveCount(left - 1);
  }
  await expect(close).toHaveAttribute("aria-disabled", "false");
  await close.click();
  await expect(b).toHaveCount(0);
}

test("AC18.8: FINANCE sets a backup approver; the same address twice is refused", async ({
  page,
}) => {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
  const row = adminRow(page, "Operations");
  await row.getByRole("button", { name: tr.admin.actions.edit }).click();
  const dialog = page.getByRole("dialog", {
    name: tr.admin.departmentForm.editTitle("Operations"),
  });
  const primary = await dialog.getByLabel(tr.admin.departmentForm.approverEmail).inputValue();
  const backup = dialog.getByLabel(tr.admin.departmentForm.backupEmail);
  await backup.fill(primary.toUpperCase());
  await dialog.getByRole("button", { name: tr.admin.departmentForm.save, exact: true }).click();
  await expect(dialog).toContainText(tr.labels.errors.BACKUP_SAME_AS_PRIMARY.what);
  await backup.fill(BACKUP);
  await dialog.getByRole("button", { name: tr.admin.departmentForm.save, exact: true }).click();
  await announced(page, tr.admin.done.departmentSaved);
  await expect(row).toContainText(BACKUP);
});

test("AC18.4 + AC18.1–AC18.3 + AC29.7: two links on submit, an undelivered email, a resend", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await setBackupApprover("Operations", BACKUP);
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);

  // AC18.4: one link per recipient, each under its role and address.
  await submit(page);
  const primary = await primaryOf(page, id);
  expect(primary).toContain("@");
  const two = block(page, d.band.submitted);
  for (const [role, email] of [
    [roles.PRIMARY, primary],
    [roles.BACKUP, BACKUP],
  ] as const) {
    await expect(two.getByText(who(role, email), { exact: true })).toBeVisible();
    await expect(field(page, d.band.submitted, role, email)).toHaveValue(
      /\/approve\/[A-Za-z0-9_-]{43}$/,
    );
  }
  await expect(two.getByRole("textbox")).toHaveCount(2);
  await copyAllAndClose(page, d.band.submitted, 2);
  await expect(deskRow(page, id)).toBeFocused();

  // AC18.1: the backup's email ran out of attempts; the desk lists it in its own group.
  await failApprovalEmail(id, "BACKUP");
  await page.goto("/");
  const undelivered = group(page, d.board.groups.undelivered);
  await expect(undelivered.locator("button[data-row]")).toHaveCount(1);
  await expect(deskRow(page, id)).toContainText(d.board.verbs.resend);
  await openDocument(page, id);
  const notice = sheet(page).getByRole("note").filter({ hasText: d.delivery.title });
  await expect(notice).toContainText(BACKUP);
  await expect(notice).toContainText(d.delivery.classes.TIMEOUT);

  // AC18.2: the undelivered role comes preselected; the new link is shown once.
  await sheet(page)
    .getByRole("button", { name: `${tr.common.actions.resend.label}…` })
    .click();
  const dialog = page.getByRole("dialog", { name: d.resendDialog.title });
  await expect(dialog.getByRole("radio", { name: new RegExp(BACKUP) })).toBeChecked();
  // Both roles still hold a usable link, so the primary stays choosable too.
  await expect(dialog.getByRole("radio")).toHaveCount(2);
  for (const r of await dialog.getByRole("radio").all()) await expect(r).toBeEnabled();
  await dialog.getByRole("button", { name: tr.common.actions.resend.label, exact: true }).click();
  await announced(page, d.resendDialog.done);
  // #95: a lone link still says whom it is for.
  const title = d.band.resent.BACKUP;
  await expect(block(page, title).getByText(who(roles.BACKUP, BACKUP))).toBeVisible();
  await expect(field(page, title, roles.BACKUP, BACKUP)).toBeVisible();
  await copyAllAndClose(page, title, 1);

  // The renewed link has not failed: the warning and the group are gone, and the row is back
  // on the list, focused, among those in approval.
  await expect(undelivered).toHaveCount(0);
  await expect(deskRow(page, id)).toBeFocused();
  await openDocument(page, id);
  await expect(sheet(page).getByRole("note").filter({ hasText: d.delivery.title })).toHaveCount(0);
});

test("AC29.7: without a backup the one link and the resend name the one recipient", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await submit(page);
  const primary = await primaryOf(page, id);
  await expect(block(page, d.band.submitted).getByRole("textbox")).toHaveCount(1);
  await expect(
    block(page, d.band.submitted).getByText(who(roles.PRIMARY, primary), { exact: true }),
  ).toBeVisible();
  // The address stands once: the row's own recipient lines give way to the link's.
  await expect(page.getByText(who(roles.PRIMARY, primary), { exact: true })).toHaveCount(1);
  await copyAllAndClose(page, d.band.submitted, 1);

  await openDocument(page, id);
  await sheet(page)
    .getByRole("button", { name: `${tr.common.actions.resend.label}…` })
    .click();
  const dialog = page.getByRole("dialog", { name: d.resendDialog.title });
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog).toContainText(d.resendDialog.to(""));
  await dialog.getByRole("button", { name: tr.common.actions.resend.label, exact: true }).click();
  const title = d.band.resent.PRIMARY;
  await expect(field(page, title, roles.PRIMARY, primary)).toBeVisible();
  await expect(
    block(page, title).getByRole("button", { name: tr.common.actions.copyLink.label }),
  ).toBeFocused();
});

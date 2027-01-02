import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { failApprovalEmail, openEnvelope, resetDocuments, setBackupApprover } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  adminRow,
  announced,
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
const role = d.delivery.roles;

test.beforeEach(async () => {
  await resetDocuments();
  await setBackupApprover("Operations", null);
});
test.afterAll(() => setBackupApprover("Operations", null));

const band = (page: Page, many: boolean) =>
  page.getByRole("region", { name: many ? d.band.titleMany : d.band.title });

/** Copies every link of the band by its button, then closes it (A2: never before). */
async function copyAllAndClose(page: Page, many: boolean) {
  const b = band(page, many);
  const close = b.getByRole("button", { name: tr.common.actions.close.label });
  for (const copy of await b
    .getByRole("button", { name: tr.common.actions.copyLink.label })
    .all()) {
    await expect(close).toHaveAttribute("aria-disabled", "true");
    await copy.click();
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

test("AC18.4 + AC18.1–AC18.3: two links on submit, an undelivered email on the desk, a resend", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await setBackupApprover("Operations", BACKUP);
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);

  // AC18.4: one link per recipient, each labelled with its role and address.
  await sheet(page).getByRole("button", { name: tr.common.actions.submit.label }).click();
  await page
    .getByRole("dialog", { name: d.submitDialog.title })
    .getByRole("button", { name: tr.common.actions.submit.label, exact: true })
    .click();
  const two = band(page, true);
  await expect(two.getByRole("textbox", { name: d.band.linkOf(role.BACKUP, BACKUP) })).toHaveValue(
    /\/approve\/[A-Za-z0-9_-]{43}$/,
  );
  await expect(two.getByRole("textbox")).toHaveCount(2);
  await copyAllAndClose(page, true);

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
  await copyAllAndClose(page, false);

  // The renewed link has not failed: the warning and the group are gone, and the row is back
  // on the list, focused, among those in approval.
  await expect(undelivered).toHaveCount(0);
  await expect(deskRow(page, id)).toBeFocused();
  await openDocument(page, id);
  await expect(sheet(page).getByRole("note").filter({ hasText: d.delivery.title })).toHaveCount(0);
});

test("without a backup the resend dialog names the one recipient and offers no choice", async ({
  page,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  await sheet(page).getByRole("button", { name: tr.common.actions.submit.label }).click();
  await page
    .getByRole("dialog", { name: d.submitDialog.title })
    .getByRole("button", { name: tr.common.actions.submit.label, exact: true })
    .click();
  await expect(band(page, false)).toBeVisible();
  await openDocument(page, id);
  await sheet(page)
    .getByRole("button", { name: `${tr.common.actions.resend.label}…` })
    .click();
  const dialog = page.getByRole("dialog", { name: d.resendDialog.title });
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog).toContainText(d.resendDialog.to(""));
  await dialog.getByRole("button", { name: tr.common.actions.cancel.label }).click();
});

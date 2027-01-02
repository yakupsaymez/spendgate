/** Slice 29 (AC29.8): "E-posta ulaşmadı" names the role, the address and why. */
import { E2E_OPERATOR } from "../playwright.config";
import type { DeskRow } from "../src/contracts/desk";
import { failApprovalEmail, openEnvelope, resetDocuments, setBackupApprover } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  backToDesk,
  deskRow,
  group,
  list,
  login,
  openedDocumentId,
  sheet,
  tr,
  upload,
} from "./support/ui";

const BACKUP = "backup-approver@test.local";
const b = tr.desk.board;
const d = tr.desk.detail;
const ERRORS = { TIMEOUT: "Connection timeout", RECIPIENT_REJECTED: "550 recipient rejected" };

test.beforeEach(async () => {
  await resetDocuments();
  await setBackupApprover("Operations", BACKUP);
  await openEnvelope("Operations", "2026-11", 1_000_000);
});
test.afterAll(() => setBackupApprover("Operations", null));

async function pendingDocument(page: Page) {
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  expect((await page.request.post(`/documents/${id}/submit`)).status()).toBe(200);
  return id;
}

/** The recipients as the Desk answer names them: the server's, not a guess of the test. */
async function primaryAddress(page: Page, id: string) {
  const rows = (await (await page.request.get("/desk")).json()) as DeskRow[];
  const target = rows.find((r) => r.id === id)?.resendTargets.find((x) => x.role === "PRIMARY");
  if (!target) throw new Error("no primary recipient");
  return target.recipient;
}

for (const failed of [["PRIMARY"], ["BACKUP"], ["PRIMARY", "BACKUP"]] as const) {
  test(`undelivered to ${failed.join(" and ")}: each role, its address and its reason`, async ({
    page,
  }) => {
    const id = await pendingDocument(page);
    const primary = await primaryAddress(page, id);
    const reasons = { PRIMARY: "RECIPIENT_REJECTED", BACKUP: "TIMEOUT" } as const;
    for (const role of failed) await failApprovalEmail(id, role, ERRORS[reasons[role]]);
    await page.goto("/");

    const undelivered = group(page, b.groups.undelivered);
    await expect(deskRow(page, id)).toContainText(b.verbs.resend);
    await expect(deskRow(page, id)).toContainText(/\d+ sa \d\d dk kaldı/);
    await deskRow(page, id).click();
    await expect(undelivered).toContainText(d.recipient(b.roles.PRIMARY, primary));
    await expect(undelivered).toContainText(d.recipient(b.roles.BACKUP, BACKUP));
    await expect(undelivered).toContainText(d.counts);
    for (const role of ["PRIMARY", "BACKUP"] as const) {
      const said = undelivered.getByText(d.failed[role]);
      if ((failed as readonly string[]).includes(role)) {
        await expect(said).toHaveText(`${d.failed[role]} ${d.failedWhy[reasons[role]]}`);
      } else await expect(said).toHaveCount(0);
    }

    // "Open document" leads to the resend that exists today.
    await undelivered.getByRole("link", { name: b.open }).click();
    await expect(
      sheet(page).getByRole("button", { name: `${tr.common.actions.resend.label}…` }),
    ).toBeVisible();
    await backToDesk(page);
    await expect(deskRow(page, id)).toBeFocused();
  });
}

const SENTENCES = {
  RECIPIENT_REJECTED: ["alıcı adresi reddedildi.", "recipient address rejected."],
  TIMEOUT: ["zaman aşımı.", "timed out."],
  CONNECTION: ["sunucuya bağlanılamadı.", "could not reach the mail server."],
  AUTH: ["kimlik doğrulama reddedildi.", "authentication refused."],
  OTHER: ["bilinmeyen hata.", "unknown error."],
} as const;

test("the five classes have their sentence in TR and EN", async ({ page }) => {
  const id = await pendingDocument(page);
  for (const [errorClass, [turkish, english]] of Object.entries(SENTENCES)) {
    await page.unroute("**/desk");
    await page.route("**/desk", async (route) => {
      const rows = (await (await route.fetch()).json()) as DeskRow[];
      for (const row of rows) {
        row.deliveryFailures = [
          { role: "PRIMARY", recipient: "a@test.local", errorClass },
        ] as never;
      }
      await route.fulfill({ json: rows });
    });
    await page.goto(`/?doc=${id}`);
    await expect(list(page)).toContainText(`Asıl onaycıya ulaşmadı: ${turkish}`);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("region", { name: "Document list" })).toContainText(
      `Not delivered to the primary approver: ${english}`,
    );
    await page.getByRole("button", { name: "Türkçe" }).click();
  }
});

import type { DocumentStatus, QuarantineReason } from "../../src/client/i18n/contract-types";
import { DICTIONARIES, tr } from "../../src/client/i18n/dictionary";
import { demoPdf } from "../../src/db/demo-files";
import { expect, type Locator, type Page } from "./test";

export { tr };

let seq = 0;
/** A real, renderable PDF; each call is a distinct file, so the SHA-256 gate (AC9.3) never trips by accident. */
export const freshPdf = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(demoPdf(`${name} #${process.pid}-${++seq}`)),
});
export type UploadFile = ReturnType<typeof freshPdf>;

export async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto("/");
  await page.getByLabel(tr.common.auth.email).fill(creds.email);
  await page.getByLabel(tr.common.auth.password).fill(creds.password);
  await page.getByRole("button", { name: tr.common.actions.login.label }).click();
  const logoutButton = page.getByRole("button", { name: tr.common.actions.logout.label });
  await expect(logoutButton.or(anyAccount(page))).toBeVisible();
}

const roleNamed = (page: Page, role: "OPERATOR" | "FINANCE") =>
  page.getByRole("button", {
    name: new RegExp(`^(${tr.common.roles[role]}|${DICTIONARIES.en.common.roles[role]})$`),
  });
/** The Desk's strip keeps who, the language and "Çıkış yap" in this menu (Slice 29). */
export const accountButton = (page: Page) => roleNamed(page, "OPERATOR");
/** Yönetim's account menu (Slice 37). */
export const accountMenu = (page: Page) => roleNamed(page, "FINANCE");
const anyAccount = (page: Page) => accountButton(page).or(accountMenu(page));

/** Presses `control` wherever it is: on an old screen's bar, or in an account menu. */
export async function fromBar(page: Page, control: Locator) {
  await expect(control.or(anyAccount(page)).first()).toBeVisible();
  if (!(await control.isVisible())) await anyAccount(page).click();
  await control.click();
}

export async function logout(page: Page) {
  await fromBar(page, page.getByRole("button", { name: tr.common.actions.logout.label }));
  await expect(page.getByRole("button", { name: tr.common.actions.login.label })).toBeVisible();
}

/** The language, wherever the screen keeps it. The Desk's menu stays open: Escape closes it. */
export async function switchLanguage(page: Page, to: "tr" | "en") {
  const choice = page.getByRole("button", { name: DICTIONARIES[to].common.lang[to] });
  await fromBar(page, choice);
  // Only the Desk: Yönetim's menu closes by itself, and an old screen's bar is not a menu.
  if ((await accountButton(page).isVisible()) && (await choice.isVisible()))
    await page.keyboard.press("Escape");
}

export const openedDocumentId = (page: Page) => new URL(page.url()).searchParams.get("doc") ?? "";

/** The full-screen document (Slice 29: "Belgeyi aç"). */
export const sheet = (page: Page) => page.getByRole("region", { name: tr.desk.paneLabel });
export const list = (page: Page) => page.getByRole("region", { name: tr.desk.listLabel });
/** A desk row, and a group of rows with its head. */
export const deskRow = (page: Page, id: string) => page.locator(`button[data-row="${id}"]`);
export const group = (page: Page, name: string) =>
  list(page).getByRole("region", { name, exact: true });
export const groupHead = (page: Page, name: string) =>
  group(page, name).getByRole("heading", { level: 3 }).getByRole("button");
export const backToDesk = (page: Page) =>
  sheet(page)
    .getByRole("button", { name: new RegExp(`← ${tr.desk.full.back}`) })
    .click();
/** Append-only audit trail of the selected document (L1). */
export const history = (page: Page) =>
  sheet(page).getByRole("region", { name: tr.documents.pane.history });

/**
 * A row of the Admin screen's Departments or Users table. Slice 19's event log repeats names and
 * e-mails, so a page-wide row search would match its rows too.
 */
const MANAGED = new RegExp(`^(${tr.admin.departments.title}|${tr.admin.users.title})`);
export const adminRow = (page: Page, text: string) =>
  page.getByRole("region", { name: MANAGED }).getByRole("row").filter({ hasText: text });

/** The open area under a department's row, or the "new department" form; named after its subject. */
export const departmentArea = (page: Page, name: string) =>
  page.getByRole("group", { name, exact: true });

/** Opens the row (a press on an open row would close it) and returns what is in it. */
export async function openDepartmentRow(page: Page, name: string) {
  await page.bringToFront();
  const area = departmentArea(page, name);
  if ((await area.count()) === 0) await adminRow(page, name).getByRole("button", { name }).click();
  await expect(area).toBeVisible();
  return area;
}

/** "Yeni departman…", filled and sent; the new row comes open and says so. */
export async function addDepartment(page: Page, name: string, approverEmail: string) {
  const a = tr.admin;
  await page.getByRole("button", { name: a.actions.newDepartment }).click();
  const form = departmentArea(page, a.departmentForm.newTitle);
  await form.getByLabel(a.departmentForm.name).fill(name);
  await form.getByLabel(a.departmentForm.approverEmail).fill(approverEmail);
  await form.getByRole("button", { name: a.departmentForm.create, exact: true }).click();
  await expect(departmentArea(page, name).getByRole("status")).toHaveText(
    a.departmentSteps.done.new,
  );
}

/** Opens the row, presses one of its actions and returns the area, now showing that step. */
export async function departmentStep(page: Page, name: string, action: string) {
  const area = await openDepartmentRow(page, name);
  await area.getByRole("button", { name: action }).click();
  return area;
}

/** "Yeni kullanıcı…", filled and sent; the new row comes open and says so. */
export async function addUser(
  page: Page,
  user: { email: string; password: string },
  role: "OPERATOR" | "FINANCE" = "OPERATOR",
) {
  const a = tr.admin;
  await page.getByRole("button", { name: a.actions.newUser }).click();
  const form = departmentArea(page, a.userForm.newTitle);
  await form.getByLabel(a.userForm.email).fill(user.email);
  await form.getByRole("radio", { name: tr.common.roles[role] }).check();
  await form.getByLabel(a.userForm.password, { exact: true }).fill(user.password);
  await form.getByRole("button", { name: a.userForm.create, exact: true }).click();
  await expect(departmentArea(page, user.email).getByRole("status")).toHaveText(
    a.userSteps.done.new,
  );
}

/** Something the screen said in a polite live region. */
export const announced = (page: Page, text: string) =>
  expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(1);

/**
 * Uploads a demo invoice through the popover (FakeLLMAdapter picks its script by file name), then
 * opens the new document full screen from its row.
 */
export async function upload(
  page: Page,
  name: string,
  department = "Operations",
  file: UploadFile = freshPdf(name),
) {
  // A document view has no upload button. Wait for whichever view is drawn (a reload takes a while).
  const openUpload = page.getByRole("button", { name: tr.common.actions.openUpload.label });
  const back = sheet(page).getByRole("button", { name: new RegExp(`← ${tr.desk.full.back}`) });
  await expect(openUpload.or(back)).toBeVisible();
  if (await back.isVisible()) await back.click();
  const before = openedDocumentId(page);
  await openUpload.click();
  const form = page.getByRole("form", { name: tr.documents.upload.title });
  await form.getByLabel(tr.documents.upload.department).selectOption({ label: department });
  await form.getByLabel(tr.documents.upload.file).setInputFiles(file);
  await form.getByRole("button", { name: tr.common.actions.upload.label, exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect.poll(() => openedDocumentId(page)).not.toBe(before);
  await list(page).getByRole("link", { name: tr.desk.board.open }).click();
  await expect(sheet(page)).toContainText(name);
}

export async function expectStatus(
  scope: Locator,
  status: DocumentStatus,
  reason?: QuarantineReason,
) {
  const mark = scope.getByTestId("sheet-status");
  await expect(mark).toContainText(tr.labels.status[status]);
  if (reason) await expect(mark).toContainText(tr.labels.reason[reason].label);
}

/** Opens a document full screen wherever it lives, by its address. */
export async function openDocument(page: Page, id: string) {
  await page.goto(`/?doc=${id}&open=1`);
  await expect.poll(() => openedDocumentId(page)).toBe(id);
}

/** Corrects through the equation input and saves (⌘↵ has its own test). */
export async function correctAndSave(page: Page, label: string, value: string) {
  await sheet(page).getByLabel(label, { exact: true }).fill(value);
  await sheet(page).getByRole("button", { name: tr.common.actions.save.label }).click();
}

/** The confirmation that stands in the open row (Slice 29), named by its question. */
export const asked = (page: Page, kind: "submit" | "resubmit" | "discard") =>
  page.getByRole("region", { name: tr.desk.ask[kind].question, exact: true });

/**
 * OPERATOR submits the selected document through the confirmation and returns the one-time
 * approval link from its row (A2). The document then lives in "Onayda".
 */
export async function submitForApproval(page: Page, label = tr.common.actions.submit.label) {
  const id = openedDocumentId(page);
  await sheet(page).getByRole("button", { name: label }).click();
  const kind = label === tr.common.actions.resubmit.label ? "resubmit" : "submit";
  const question = asked(page, kind);
  await expect(
    question.getByRole("button", { name: tr.common.actions.cancel.label }),
  ).toBeFocused();
  await question.getByRole("button", { name: tr.desk.ask[kind].ok, exact: true }).click();
  const field = page.getByRole("textbox", { name: tr.desk.band.linkLabel });
  await expect(field).toBeVisible();
  const link = await field.inputValue();
  // The row shows an absolute URL on the app's own origin, never a bare path.
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  expect(new URL(link).pathname).toMatch(/^\/approve\/[A-Za-z0-9_-]{43}$/);
  await openDocument(page, id);
  await expectStatus(sheet(page), "RESERVED");
  return link;
}

/** Discard (D3) asks once more in the row; the document then lives in "Kapandı". */
export async function discardOpen(page: Page) {
  const id = openedDocumentId(page);
  await sheet(page).getByRole("button", { name: tr.common.actions.discard.label }).click();
  await asked(page, "discard")
    .getByRole("button", { name: tr.desk.ask.discard.ok, exact: true })
    .click();
  await announced(page, tr.desk.ask.discarded);
  await openDocument(page, id);
  await expectStatus(sheet(page), "DISCARDED");
}

/** The approver decides through the question asked in place; returns the page's region. */
export async function decide(approver: Page, decision: "approve" | "reject") {
  const region = approver.getByRole("region", { name: tr.approval.title });
  const label = tr.common.actions[decision].label;
  await region.getByRole("button", { name: label }).click();
  const dialog = region.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: tr.common.actions.cancel.label })).toBeFocused();
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(region.getByRole("heading", { name: tr.approval.receipt.title })).toBeVisible();
  return region;
}

/** Slice 29: the confirmation in the row, and a request that gets no answer. Nothing is queued. */
import { E2E_OPERATOR } from "../playwright.config";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Locator, type Page, test } from "./support/test";
import {
  announced,
  asked,
  backToDesk,
  deskRow,
  group,
  list,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  tr,
  upload,
} from "./support/ui";

const d = tr.desk.ask;
const cancelLabel = tr.common.actions.cancel.label;

test.beforeEach(async ({ page }) => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
});

function posts(page: Page, action: string) {
  const seen = { count: 0 };
  page.on("request", (r) => {
    if (r.method() === "POST" && new RegExp(`/documents/[^/]+/${action}$`).test(r.url()))
      seen.count++;
  });
  return seen;
}
const statusOf = async (page: Page, id: string) =>
  ((await (await page.request.get(`/documents/${id}`)).json()) as { status: string }).status;
const deskAnswers = (page: Page) =>
  page.waitForResponse((r) => new URL(r.url()).pathname === "/desk" && r.ok());
/** Where a button stands inside the question, whatever group the row is in. */
const offset = async (question: Locator, button: Locator) =>
  ((await button.boundingBox())?.y ?? 0) - ((await question.boundingBox())?.y ?? 0);

/** One passed document, its row open on the list. */
async function openRow(page: Page, name = "fatura-onay.pdf") {
  await upload(page, name);
  const id = openedDocumentId(page);
  await backToDesk(page);
  await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
  return id;
}

async function ask(page: Page, kind: "submit" | "discard") {
  await list(page).getByRole("button", { name: d[kind].open }).click();
  const question = asked(page, kind);
  const cancel = question.getByRole("button", { name: cancelLabel });
  await expect(cancel).toBeFocused();
  const ok = question.getByRole("button", { name: d[kind].ok, exact: true });
  return { question, cancel, ok };
}

test("AC29.5: the question names no address; Vazgeç and Esc give the focus back and send nothing", async ({
  page,
}) => {
  const id = await openRow(page);
  const sent = posts(page, "(submit|discard)");
  for (const kind of ["submit", "discard"] as const) {
    const { question, cancel } = await ask(page, kind);
    await expect(question).toContainText(d[kind].final);
    if (kind === "submit") {
      await expect(question).toContainText("Onay e-postası departman onaycısına gider.");
      await expect(question).not.toContainText("@");
    }
    // The other actions and the link give way to the question.
    await expect(list(page).getByRole("link", { name: tr.desk.board.open })).toHaveCount(0);
    for (const key of ["j", "n", "u"]) await page.keyboard.press(key);
    await expect(cancel).toBeFocused();
    await expect(page.getByRole("form", { name: tr.documents.upload.title })).toHaveCount(0);

    await cancel.click();
    await expect(question).toHaveCount(0);
    await expect(list(page).getByRole("button", { name: d[kind].open })).toBeFocused();
    await ask(page, kind);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(list(page).getByRole("button", { name: d[kind].open })).toBeFocused();
    await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
  }
  // An unsent question does not outlive its open row.
  await ask(page, "submit");
  await deskRow(page, id).click();
  await deskRow(page, id).click();
  await expect(asked(page, "submit")).toHaveCount(0);
  expect(sent.count).toBe(0);
});

for (const kind of ["submit", "discard"] as const) {
  test(`${kind} in flight: both buttons and Esc are shut and the row stays`, async ({ page }) => {
    const other = await openRow(page, "fatura-tutarli.pdf");
    const id = await openRow(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/documents/${id}/${kind}`, async (route) => {
      await held;
      await route.continue();
    });
    const { question, cancel, ok } = await ask(page, kind);
    const at = await offset(question, cancel);
    await ok.click();
    await expect(ok).toBeDisabled();
    await expect(cancel).toBeDisabled();
    await expect(question.getByRole("status")).toHaveText(d[kind].sending);
    expect(await offset(question, cancel)).toBeCloseTo(at, 0);

    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await deskRow(page, other).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(deskRow(page, other)).toHaveAttribute("aria-expanded", "false");
    await expect(question).toBeVisible();

    release();
    await expect(question).toHaveCount(0);
    if (kind === "submit") {
      await expect(page.getByRole("textbox", { name: tr.desk.band.linkLabel })).toBeVisible();
    } else {
      // Said where it is seen and heard; the next job opens by itself.
      await announced(page, d.discarded);
      await expect(list(page).getByText(d.discarded)).toBeVisible();
      await expect(deskRow(page, other)).toHaveAttribute("aria-expanded", "true");
      await expect(deskRow(page, other)).toBeFocused();
    }
  });

  test(`${kind} without a network: not queued, and the sentence waits for the operator`, async ({
    page,
    context,
  }) => {
    const id = await openRow(page);
    const sent = posts(page, kind);
    const { question, cancel, ok } = await ask(page, kind);
    const at = await offset(question, cancel);

    await context.setOffline(true);
    await ok.click();
    const answer = question.getByRole("alert");
    await expect(answer).toHaveText(d[kind].noAnswer);
    const refresh = question.getByRole("button", { name: d.refresh });
    await expect(refresh).toBeFocused();
    await expect(cancel).toBeEnabled();
    expect(await offset(question, cancel)).toBeCloseTo(at, 0);
    // A refresh that fails too changes nothing.
    await refresh.click();
    await expect(
      list(page).getByRole("alert").filter({ hasText: tr.desk.states.lost }),
    ).toBeVisible();
    await expect(answer).toHaveText(d[kind].noAnswer);
    await expect(refresh).toBeFocused();

    const fresh = deskAnswers(page);
    await context.setOffline(false);
    await fresh;
    await expect(
      list(page).getByRole("alert").filter({ hasText: tr.desk.states.lost }),
    ).toHaveCount(0);
    await expect(answer).toHaveText(d[kind].noAnswer);
    expect(sent.count).toBe(1);
    expect(await statusOf(page, id)).toBe("EXTRACTED");

    await refresh.click();
    await expect(question).toHaveCount(0);
    await expect(list(page).getByRole("button", { name: d[kind].open })).toBeFocused();
    // And it can be tried again.
    const again = await ask(page, kind);
    await again.ok.click();
    await expect.poll(() => statusOf(page, id)).not.toBe("EXTRACTED");
  });

  test(`${kind} whose answer is lost: the moved row keeps the sentence until refreshed`, async ({
    page,
  }) => {
    const other = await openRow(page, "fatura-tutarli.pdf");
    const id = await openRow(page);
    await page.route(`**/documents/${id}/${kind}`, async (route) => {
      await route.fetch();
      await route.abort();
    });
    const { question, ok } = await ask(page, kind);
    await ok.click();
    const answer = question.getByRole("alert");
    await expect(answer).toHaveText(d[kind].noAnswer);

    // The list refreshed by itself: the row is in its new group, still open, still unanswered.
    const moved = group(page, tr.desk.board.groups[kind === "submit" ? "pending" : "discarded"]);
    await expect(moved.locator(`button[data-row="${id}"]`)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(answer).toHaveText(d[kind].noAnswer);
    const refresh = question.getByRole("button", { name: d.refresh });
    await expect(refresh).toBeFocused();

    await refresh.click();
    await expect(question).toHaveCount(0);
    if (kind === "submit") {
      await expect(list(page)).toContainText(d.lost);
      await expect(page.getByRole("textbox", { name: tr.desk.band.linkLabel })).toHaveCount(0);
      await expect(deskRow(page, id)).toBeFocused();
    } else {
      await announced(page, d.discarded);
      await expect(deskRow(page, other)).toHaveAttribute("aria-expanded", "true");
      await expect(deskRow(page, other)).toBeFocused();
    }
  });
}

test("a resend without a network fails at once and is not sent when it returns", async ({
  page,
  context,
}) => {
  await upload(page, "fatura-onay.pdf");
  const id = openedDocumentId(page);
  expect((await page.request.post(`/documents/${id}/submit`)).status()).toBe(200);
  await openDocument(page, id);
  const sent = posts(page, "resend");
  await sheet(page)
    .getByRole("button", { name: `${tr.common.actions.resend.label}…` })
    .click();
  const dialog = page.getByRole("dialog", { name: tr.desk.resendDialog.title });
  await context.setOffline(true);
  await dialog.getByRole("button", { name: tr.common.actions.resend.label, exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(tr.labels.errors.NETWORK.what);

  const fresh = deskAnswers(page);
  await context.setOffline(false);
  await fresh;
  expect(sent.count).toBe(1);
  await expect(dialog.getByRole("alert")).toContainText(tr.labels.errors.NETWORK.what);
});

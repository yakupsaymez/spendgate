/** Slice 29: the four blocks, one answer to "can it be submitted", and the budget bar. */
import { E2E_OPERATOR } from "../playwright.config";
import { formatMinor, formatMinorPlain, shortAmount } from "../src/client/format/money";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { DeskRow } from "../src/contracts/desk";
import {
  archiveDepartment,
  closeEnvelope,
  expirePendingApproval,
  openDepartment,
  openEnvelope,
  resetDocuments,
} from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  asked,
  backToDesk,
  deskRow,
  list,
  login,
  openedDocumentId,
  sheet,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

const en = DICTIONARIES.en;

test.beforeEach(resetDocuments);

const netOf = async (page: Page, id: string) => {
  const rows = (await (await page.request.get("/desk")).json()) as DeskRow[];
  return rows.find((r) => r.id === id)?.netMinor ?? 0;
};

/** Submits by the API and returns the approval token. */
async function submit(page: Page, id: string) {
  const res = await page.request.post(`/documents/${id}/submit`);
  const { approvalLink } = (await res.json()) as { approvalLink: string };
  return new URL(approvalLink, page.url()).pathname.split("/").at(-1) ?? "";
}

test("AC29.4: each of the four blocks says why on the closed and the open row, in TR and EN", async ({
  page,
}) => {
  const name = "Engelli";
  await openDepartment(name, "engelli@test.local");
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-tutarli.pdf", name);
  const id = openedDocumentId(page);
  const net = await netOf(page, id);
  const row = deskRow(page, id);
  /** The list, whichever language it is named in. */
  const desk = page.getByRole("region", {
    name: new RegExp(`^(${tr.desk.listLabel}|${en.desk.listLabel})$`),
  });
  const bar = desk.getByRole("img");

  /** Opens the row and checks it in both languages; ends in Turkish. */
  const says = async (check: (d: typeof tr, lang: "tr" | "en") => Promise<void>) => {
    await page.goto(`/?doc=${id}`);
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await check(tr, "tr");
    await switchLanguage(page, "en");
    await check(en, "en");
    await switchLanguage(page, "tr");
  };
  const month = (lang: "tr" | "en") => (lang === "tr" ? "Kasım" : "November");
  const closedRow = row.locator(".sv-row-sub--stop");

  // No budget entered: no bar.
  await says(async (d, lang) => {
    await expect(closedRow).toHaveText(d.desk.blocks.row.noEnvelope(month(lang)));
    await expect(desk).toContainText(d.desk.blocks.open.noEnvelope(name, month(lang)));
    await expect(bar).toHaveCount(0);
  });

  // Short: the row names the amount, the bar what is missing.
  await openEnvelope(name, "2026-11", 100);
  await says(async (d, lang) => {
    const missing = formatMinor(net - 100, lang);
    await expect(closedRow).toHaveText(d.desk.blocks.row.short(missing));
    await expect(desk).toContainText(d.desk.blocks.open.short);
    await expect(desk).toContainText(d.desk.budgetBar.over(missing));
    await expect(bar).toHaveCount(1);
    await expect(desk).toContainText(d.desk.budgetBar.shortBy(shortAmount(net - 100, lang, "up")));
    await expect(desk.locator(".sv-dk")).toContainText(d.desk.budgetBar.missing);
  });

  // A budget of zero draws no bar.
  await openEnvelope(name, "2026-11", 0);
  await says(async (d, lang) => {
    await expect(desk).toContainText(d.desk.budgetBar.zero(month(lang), formatMinorPlain(0, lang)));
    await expect(bar).toHaveCount(0);
  });

  // Closed period: the dates instead of a sentence.
  await openEnvelope(name, "2026-11", 1_000_000);
  await closeEnvelope(name, "2026-11");
  await says(async (d, lang) => {
    await expect(closedRow).toHaveText(d.desk.blocks.row.periodClosed);
    const table = desk.getByRole("region", { name: d.desk.blocks.period.title });
    await expect(table.locator("dt")).toHaveText([
      d.desk.blocks.period.invoiceDate,
      d.desk.blocks.period.period,
      d.desk.blocks.period.closedOn,
    ]);
    await expect(table.locator("dd")).toHaveText([
      lang === "tr" ? "15.11.2026" : "2026-11-15",
      `${month(lang)} 2026`,
      lang === "tr" ? /^\d\d\.\d\d\.\d{4}$/ : /^\d{4}-\d\d-\d\d$/,
    ]);
    await expect(bar).toHaveCount(0);
  });
  // Without the budgets' answer the closing day is not guessed.
  await page.route("**/envelopes", (route) => route.abort());
  await page.goto(`/?doc=${id}`);
  const table = list(page).getByRole("region", { name: tr.desk.blocks.period.title });
  await expect(table.locator("dt")).toHaveText([
    tr.desk.blocks.period.invoiceDate,
    tr.desk.blocks.period.period,
  ]);
  await page.unroute("**/envelopes");

  // Archived comes first, over the closed period.
  await archiveDepartment(name);
  await says(async (d) => {
    await expect(closedRow).toHaveText(d.desk.blocks.row.archived);
    await expect(desk).toContainText(d.desk.blocks.open.archived);
    await expect(bar).toHaveCount(0);
    await expect(desk.getByRole("region", { name: d.desk.blocks.period.title })).toHaveCount(0);
  });
});

test("AC29.13: the bar's widths are percent classes and its breakdown names the slate parts", async ({
  page,
}) => {
  const limit = 1_000_000;
  await openEnvelope("Operations", "2026-11", limit);
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const waiting = openedDocumentId(page);
  await upload(page, "fatura-tutarli.pdf");
  const id = openedDocumentId(page);
  const net = await netOf(page, id);
  const held = await netOf(page, waiting);
  await submit(page, waiting);

  await page.goto(`/?doc=${id}`);
  const b = tr.desk.budgetBar;
  const section = list(page).getByRole("region", { name: b.effect });
  await expect(section.getByRole("heading")).toHaveText(b.title);
  const left = limit - held - net;
  await expect(section).toContainText(b.left(shortAmount(left, "tr", "down")));

  const toggle = section.getByRole("button");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(section.locator("dt")).toHaveText([
    b.budgetOf("Kasım"),
    b.posted,
    `${b.pending} · 1`,
    b.mine,
    b.leftIfSubmitted,
  ]);
  await expect(section.locator("dd")).toHaveText([
    formatMinor(limit, "tr"),
    `− ${formatMinor(0, "tr")}`,
    `− ${formatMinor(held, "tr")}`,
    `− ${formatMinor(net, "tr")}`,
    formatMinor(left, "tr"),
  ]);

  const img = section.getByRole("img");
  await expect(img.locator("[style]")).toHaveCount(0);
  const slate = img.locator(".sv-bar-pending");
  await expect(slate).toHaveClass(new RegExp(`sv-pct-${Math.floor((held * 100) / limit)}\\b`));
  const whole = (await img.boundingBox())?.width ?? 0;
  const part = (await slate.boundingBox())?.width ?? 0;
  expect(Math.abs(part / whole - Math.floor((held * 100) / limit) / 100)).toBeLessThan(0.01);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await expect(section.locator("dl")).toHaveCount(0);

  await switchLanguage(page, "en");
  await expect(page.getByRole("region", { name: en.desk.budgetBar.effect })).toContainText(
    en.desk.budgetBar.left(shortAmount(left, "en", "down")),
  );
});

for (const expired of [false, true]) {
  const what = expired ? "an expired" : "a passed";
  test(`AC29.4: ${what} document of an archived department opens no confirmation on any way`, async ({
    page,
    context,
  }) => {
    const name = "Arsivlik";
    await openDepartment(name, "arsivlik@test.local");
    await openEnvelope(name, "2026-11", 1_000_000);
    await login(page, E2E_OPERATOR);
    await upload(page, "fatura-onay.pdf", name);
    const id = openedDocumentId(page);
    if (expired) {
      const token = await submit(page, id);
      await expirePendingApproval(id);
      await page.request.get(`/approvals/${token}`);
    }
    await backToDesk(page);
    let sent = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/documents\/[^/]+\/submit$/.test(r.url())) sent++;
    });

    const label = expired ? tr.common.actions.resubmit.label : tr.common.actions.submit.label;
    const kind = expired ? "resubmit" : "submit";
    const question = asked(page, kind);
    const rowButton = () => list(page).getByRole("button", { name: tr.desk.ask[kind].open });
    const option = (text: string) => page.getByRole("option").filter({ hasText: text });
    const openList = async () => {
      await page.goto(`/?doc=${id}`);
      await expect(deskRow(page, id)).toHaveAttribute("aria-expanded", "true");
    };
    const openPalette = async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(option(tr.common.actions.nextJob.label)).toHaveCount(1);
    };
    const openFull = async () => {
      await page.goto(`/?doc=${id}&open=1`);
      await expect(sheet(page).getByTestId("sheet-status")).toBeVisible();
    };
    const button = () => sheet(page).getByRole("button", { name: label });

    // The twin, before the department is archived: every way asks.
    await openList();
    await page.keyboard.press("s");
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await rowButton().click();
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await openPalette();
    await option(tr.common.actions.submit.label).click();
    // The palette's closing does not take the focus from the question.
    await expect(
      question.getByRole("button", { name: tr.common.actions.cancel.label }),
    ).toBeFocused();
    await page.keyboard.press("Escape");

    // A list that could not be refreshed offers neither, in the palette too.
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(list(page).getByRole("alert")).toBeVisible();
    await expect(rowButton()).toBeDisabled();
    await page.keyboard.press("s");
    await expect(question).toHaveCount(0);
    await openPalette();
    await expect(option(tr.common.actions.submit.label)).toHaveCount(0);
    await expect(option(tr.common.actions.discard.label)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await context.setOffline(false);

    await openFull();
    await button().click();
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await openFull();
    // Off the buttons: a single key pressed on one is left to it.
    await page.locator("#pn-h").focus();
    await page.keyboard.press("s");
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");

    await archiveDepartment(name);
    await openList();
    await expect(deskRow(page, id)).toContainText(tr.desk.blocks.row.archived);
    await expect(rowButton()).toHaveCount(0);
    await page.keyboard.press("s");
    await expect(question).toHaveCount(0);
    await openPalette();
    await expect(option(tr.common.actions.submit.label)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await openFull();
    await expect(sheet(page)).toContainText(tr.desk.reasons.archived);
    await expect(button()).toHaveCount(0);
    // The budget's sum would promise room that the server refuses.
    await expect(
      sheet(page).getByRole("heading", { name: new RegExp(`^${tr.documents.pane.budget}:`) }),
    ).toHaveCount(0);
    await page.locator("#pn-h").focus();
    await page.keyboard.press("s");
    await expect(question).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    expect(sent).toBe(0);
  });
}

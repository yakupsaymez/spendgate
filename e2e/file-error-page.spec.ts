// Slice 28 (AC28.1, AC28.2, AC28.8): the invoice opened in a tab of its own when it cannot be
// served, seen in a real browser: the page under its own security policy, its language, and what the
// app sends as referrer. The words are spelled out here on purpose, not read from the server or the
// dictionary.
import { E2E_OPERATOR } from "../playwright.config";
import { markFilePurged, openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import {
  decide,
  discardOpen,
  login,
  openedDocumentId,
  submitForApproval,
  upload,
} from "./support/ui";

const UNKNOWN = "00000000-0000-4000-8000-000000000000";

// Before each test: two of them submit the same invoice, and the second would be a duplicate.
test.beforeEach(async () => {
  await resetDocuments();
  await openEnvelope("Operations", "2026-11", 1_000_000);
});

/** A CSP refusal is reported on the console; the failed navigation itself is expected. */
function watchCsp(page: Page) {
  const refused: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) refused.push(message.text());
  });
  return refused;
}

test("AC28.1: 401 shows the session sentence, on a phone too", async ({ page }) => {
  const refused = watchCsp(page);
  await page.setViewportSize({ width: 375, height: 800 });
  const res = await page.goto(`/documents/${UNKNOWN}/file?lang=tr`);
  expect(res?.status()).toBe(401);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Oturumunuz kapandı.");
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByText("Savak", { exact: true })).toBeVisible();
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBe(0);
  expect(refused).toEqual([]);
});

test("AC28.1: the retry link asks again and says it is loading", async ({ page }) => {
  const refused = watchCsp(page);
  await login(page, E2E_OPERATOR);
  await page.goto(`/documents/${UNKNOWN}/file?lang=en`);
  const retry = page.getByRole("link", { name: "Try again" });
  const box = await retry.boundingBox();
  expect(box?.height).toBe(48);
  // A page that is being left cannot be read, so the first click stays here.
  await page.evaluate(() =>
    document.addEventListener("click", (event) => event.preventDefault(), { once: true }),
  );
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Loading the invoice…");
  const again = page.waitForResponse("**/documents/**");
  await retry.click();
  expect((await again).status()).toBe(404);
  await expect(page.getByRole("status")).toHaveText("");
  expect(refused).toEqual([]);
});

test("AC28.1: a removed file says why (410)", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  await upload(page, "demo-invalid-math.pdf", "Operations");
  await discardOpen(page);
  // AC28.2: the new-tab link carries the page's language.
  const link = page.locator(".fp-view a.fp-open");
  await expect(link).toHaveAttribute("href", /\/file\?lang=tr$/);
  const id = openedDocumentId(page);
  expect(id).not.toBe("");
  await markFilePurged(id);
  const res = await page.goto(`/documents/${id}/file?lang=tr`);
  expect(res?.status()).toBe(410);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Saklama süresi dolduğu için dosya kaldırıldı.",
  );
});

test("AC28.2: the approver's tab speaks the language of the decision page", async ({ page }) => {
  const refused = watchCsp(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf", "Operations");
  await page.goto(await submitForApproval(page));
  // The test browser has no PDF viewer, so the pane offers the new tab.
  const link = page.locator(".sv-ap-pane a[target=_blank]");
  await expect(link).toHaveAttribute("href", /&lang=tr$/);
  const turkish = (await link.getAttribute("href")) as string;
  await page.getByRole("button", { name: "English" }).click();
  await expect(link).toHaveAttribute("href", /&lang=en$/);
  const english = (await link.getAttribute("href")) as string;
  await page.getByRole("button", { name: "Türkçe" }).click();
  await decide(page, "approve");

  // The decision used the link up, so the same two addresses are refused now.
  for (const [href, title] of [
    [english, "Link no longer valid"],
    [turkish, "Link geçersiz"],
  ] as const) {
    const res = await page.goto(href);
    expect(res?.status()).toBe(410);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("link")).toHaveCount(0);
  }
  expect(refused).toEqual([]);
});

for (const decision of ["approve", "reject"] as const) {
  test(`AC28.8: login and ${decision} carry an Origin and no Referer`, async ({ page }) => {
    const postTo = (path: string) =>
      page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(path));
    const loggedIn = postTo("/auth/login");
    await login(page, E2E_OPERATOR);
    const origin = new URL(page.url()).origin;
    await upload(page, "fatura-onay.pdf", "Operations");
    await page.goto(await submitForApproval(page));
    const decided = postTo(`/${decision}`);
    await decide(page, decision);
    for (const request of [await loggedIn, await decided]) {
      const headers = await request.allHeaders();
      expect(headers.origin, request.url()).toBe(origin);
      expect(headers.referer, request.url()).toBeUndefined();
    }
  });
}

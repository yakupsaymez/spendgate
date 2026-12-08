import { expect, test } from "@playwright/test";
import { E2E_FINANCE } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { login, tr } from "./support/ui";

// With no envelope there is no period switcher in #bar, so nothing pushed the "Zarf limiti"
// button to the right and its right-anchored popover opened off the left edge of the screen.
test.beforeAll(resetDocuments);

const b = tr.budget;

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`zero envelopes: the envelope limit popover stays inside a ${viewport.width}px viewport`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await login(page, E2E_FINANCE);
    await expect(page.getByText(b.empty)).toBeVisible();
    await page.getByRole("button", { name: tr.common.actions.newEnvelope.label }).click();
    const form = page.getByRole("form", { name: b.limitForm.title });
    await expect(form).toBeVisible();
    const box = await form.boundingBox();
    if (!box) throw new Error("popover has no box");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  });
}

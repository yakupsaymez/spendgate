import { expect, test } from "@playwright/test";
import { E2E_OPERATOR } from "../playwright.config";
import { resetDocuments } from "./support/db";
import { discardOpen, expectStatus, login, sheet, tr, upload } from "./support/ui";

test.beforeAll(resetDocuments);

for (const [row, file, reason] of [
  [1, "fatura-zaman-asimi.pdf", "PARSE_FAILED"],
  [2, "fatura-usd.pdf", "UNSUPPORTED_CONTENT"],
] as const) {
  test(`rows ${row}, 8: ${reason} is not correctable and can only be discarded`, async ({
    page,
  }) => {
    await login(page, E2E_OPERATOR);
    await upload(page, file);
    const detail = sheet(page);
    await expectStatus(detail, "QUARANTINED", reason);
    await expect(detail.getByText(tr.labels.reason[reason].note)).toBeVisible();
    await expect(detail.getByRole("button", { name: tr.common.actions.correct.label })).toHaveCount(
      0,
    );
    await discardOpen(page);
    await page.reload();
    await expectStatus(detail, "DISCARDED");
  });
}

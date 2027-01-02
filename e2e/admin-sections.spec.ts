import { E2E_FINANCE } from "../playwright.config";
import { isolateAdminFixtures } from "./support/db";
import { expect, test } from "./support/test";
import { addDepartment, adminRow, login, tr } from "./support/ui";

const a = tr.admin;

test.beforeAll(isolateAdminFixtures);

test("AC37.7: a failed list says so in its own place and can be asked again", async ({ page }) => {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
  const section = page.getByRole("region", { name: a.departments.title });
  const add = page.getByRole("button", { name: a.actions.newDepartment });
  const list = "**/admin/departments";
  await page.route(list, (route) => route.abort());
  await page.reload();
  await expect(section.getByRole("alert")).toContainText(a.departments.failed);
  await expect(section.getByRole("table")).toHaveCount(0);
  await expect(add).toBeDisabled();
  await expect(page.getByRole("region", { name: a.users.title })).toContainText(E2E_FINANCE.email);

  // Asking again takes the alert and its button away; when that fails too, the new button has the
  // focus.
  const retry = section.getByRole("button", { name: tr.common.actions.retry.label });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.unroute(list);
  await page.route(list, async (route) => {
    await held;
    await route.abort();
  });
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(section.getByRole("status")).toHaveText(a.departments.loading);
  release();
  await expect(section.getByRole("alert")).toContainText(a.departments.failed);
  await expect(retry).toBeFocused();

  await page.unroute(list);
  await retry.press("Enter");
  await expect(adminRow(page, "Operations")).toBeVisible();
  await expect(add).toBeEnabled();
  await expect(section.getByRole("heading", { name: a.departments.title })).toBeFocused();
});

test("a new department shows even when the list cannot be fetched again", async ({ page }) => {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
  await expect(adminRow(page, "Operations")).toBeVisible();
  await page.route("**/admin/departments", (route) =>
    route.request().method() === "GET" ? route.abort() : route.continue(),
  );
  const name = `Listesiz-${Date.now().toString(36)}`;
  await addDepartment(page, name, "lead@test.local");
  await expect(adminRow(page, name)).toBeVisible();
});

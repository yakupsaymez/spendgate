import { E2E_FINANCE } from "../../playwright.config";
import type { Page } from "./test";
import { type departmentArea, departmentStep, login, tr } from "./ui";

const a = tr.admin;
const f = a.departmentForm;

export async function openAdmin(page: Page) {
  await login(page, E2E_FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();
}

export const newButton = (page: Page) =>
  page.getByRole("button", { name: a.actions.newDepartment });

export const cancelIn = (area: ReturnType<typeof departmentArea>) =>
  area.getByRole("button", { name: tr.common.actions.cancel.label });

export async function openEdit(page: Page, name: string) {
  const area = await departmentStep(page, name, a.actions.edit);
  return {
    area,
    name: area.getByLabel(f.name),
    approver: area.getByLabel(f.approverEmail),
    backup: area.getByLabel(f.backupEmail),
    status: area.getByRole("status").last(),
    save: area.getByRole("button", { name: f.save, exact: true }),
  };
}

import { sql } from "drizzle-orm";
import { E2E_DATABASE_URL } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { createDb } from "../src/db/client";
import { seedFirstFinance } from "../src/db/seed-production";
import { assertTestDatabaseName, truncateTestTables } from "../tests/db-guard";
import { flattenDictionary } from "../tests/i18n-flatten";
import { expect, type Locator, type Page, test } from "./support/test";
import {
  announced,
  decide,
  expectStatus,
  login,
  logout,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  switchLanguage,
  tr,
  upload,
} from "./support/ui";

// AC14.3/AC14.4: an installation that only had migrations and the production seed. Runs as the
// `first-run` project, the teardown of `seed`: after `chromium`, never beside it (workers: 1).
test.describe.configure({ mode: "serial" });

const en = DICTIONARIES.en;
const KEYS = [...flattenDictionary(tr).keys()];
const FINANCE = { email: "first-finance@test.local", password: "first-finance-pass" };
const OPERATOR = { email: "first-operator@test.local", password: "first-operator-pass" };
const DEPT = "Satın Alma";
const APPROVER = "first-approver@test.local";

test.beforeAll(async () => {
  assertTestDatabaseName(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    // CASCADE (tests/db-guard.ts:24) also empties every table that references these.
    await truncateTestTables(db, ["users", "departments", "documents", "budget_envelopes"]);
    await seedFirstFinance(db, FINANCE);
    // K2: every public table is empty except the one FINANCE account and its SYSTEM USER_CREATED
    // event (ADR-0012 §2); drizzle's own schema stays.
    const tables = await db.execute<{ name: string }>(sql`SELECT table_name AS name
      FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    expect(tables.length).toBeGreaterThan(5);
    for (const { name } of tables) {
      const [row] = await db.execute<{ n: number }>(
        sql.raw(`SELECT count(*)::int AS n FROM "${name}"`),
      );
      expect(row?.n, name).toBe(name === "users" || name === "admin_events" ? 1 : 0);
    }
    const [fin] = await db.execute<{ role: string }>(sql`SELECT role FROM users`);
    expect(fin?.role).toBe("FINANCE");
  } finally {
    await close();
  }
});

/** AC14.4: no dictionary key path and no table skeleton inside an empty state. */
async function expectCleanEmpty(page: Page, scope: Locator) {
  // biome-ignore lint/performance/useDomNodeTextContent: only rendered, visible text counts here.
  const text = await page.locator("body").innerText();
  expect(KEYS.filter((k) => text.includes(k))).toEqual([]);
  await expect(scope.locator("table, thead")).toHaveCount(0);
}

const setLang = (page: Page, lang: "tr" | "en") => switchLanguage(page, lang);

async function bothLanguages(page: Page, check: (d: typeof tr) => Promise<void>) {
  await check(tr);
  await setLang(page, "en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await check(en);
  await setLang(page, "tr");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
}

const budgetLeft = (page: Page, d: typeof tr) =>
  page.getByRole("region", { name: d.budget.listLabel });
const budgetPane = (page: Page, d: typeof tr) =>
  page.getByRole("region", { name: d.budget.paneLabel });

test("AC14.4: FINANCE's empty Budget and Admin name the next step (TR and EN)", async ({
  page,
}) => {
  await login(page, FINANCE);
  await bothLanguages(page, async (d) => {
    await expect(budgetLeft(page, d)).toContainText(d.budget.emptyNoDepartments);
    await expect(budgetPane(page, d)).toContainText(d.budget.noEnvelopeLedger);
    await expectCleanEmpty(page, page.locator("main"));
  });

  await page.getByRole("link", { name: tr.common.screens.admin }).click();
  await bothLanguages(page, async (d) => {
    const departments = page.getByRole("region", {
      name: new RegExp(`^${d.admin.departments.title}`),
    });
    await expect(departments).toContainText(d.admin.departments.empty);
    await expectCleanEmpty(page, departments);
  });
});

test("AC14.3: from an empty installation to POSTED through the UI only", async ({
  page,
  browser,
}) => {
  const a = tr.admin;
  await login(page, FINANCE);
  await page.getByRole("link", { name: tr.common.screens.admin }).click();

  await page.getByRole("button", { name: a.actions.newDepartment }).click();
  const deptDialog = page.getByRole("dialog", { name: a.departmentForm.newTitle });
  await deptDialog.getByLabel(a.departmentForm.name).fill(DEPT);
  await deptDialog.getByLabel(a.departmentForm.approverEmail).fill(APPROVER);
  await deptDialog.getByRole("button", { name: a.departmentForm.create, exact: true }).click();
  await announced(page, a.done.departmentCreated);

  await page.getByRole("button", { name: a.actions.newUser }).click();
  const userDialog = page.getByRole("dialog", { name: a.userForm.title });
  await userDialog.getByLabel(a.userForm.email).fill(OPERATOR.email);
  await userDialog.getByLabel(a.userForm.role).selectOption({ label: tr.common.roles.OPERATOR });
  await userDialog.getByLabel(a.userForm.password).fill(OPERATOR.password);
  await userDialog.getByRole("button", { name: a.userForm.ok, exact: true }).click();
  await announced(page, a.done.userCreated);

  // A department now exists: the Budget's next step is the envelope; the ledger is still empty.
  await page.getByRole("link", { name: tr.common.screens.budget }).click();
  await bothLanguages(page, async (d) => {
    await expect(budgetLeft(page, d)).toContainText(d.budget.empty);
    await expect(budgetPane(page, d)).toContainText(d.budget.noEnvelopeLedger);
    await expectCleanEmpty(page, page.locator("main"));
  });

  const b = tr.budget;
  await page.getByRole("button", { name: tr.common.actions.newEnvelope.label }).click();
  const form = page.getByRole("form", { name: b.limitForm.title });
  await form.getByLabel(b.limitForm.department).selectOption({ label: DEPT });
  await form.getByLabel(b.limitForm.month, { exact: true }).selectOption({ label: "Kasım" });
  await form.getByLabel(b.limitForm.year, { exact: true }).selectOption("2026");
  await form.getByLabel(b.limitForm.limit).fill("10.000,00");
  await form.getByRole("button", { name: tr.common.actions.saveLimit.label }).click();
  const zarf = page.getByRole("article", { name: b.envelopeOf(DEPT, "Kasım 2026") });
  await expect(zarf).toContainText("10.000,00 ₺");
  // The selected envelope's ledger: no entry yet, and it says where entries come from.
  await bothLanguages(page, async (d) => {
    const entries = budgetPane(page, d).getByRole("region", {
      name: new RegExp(d.budget.entries.title),
    });
    await expect(entries).toContainText(d.budget.entries.empty);
    await expectCleanEmpty(page, entries);
  });
  await logout(page);

  // The operator FINANCE opened signs in without any seed; the empty Desk says how to start.
  await login(page, OPERATOR);
  await bothLanguages(page, async (d) => {
    // I3: the empty Desk names the next step.
    await expect(page.locator("main")).toContainText(d.desk.states.emptyMine.join(" "));
    await expectCleanEmpty(page, page.locator("main"));
  });

  await upload(page, "fatura-onay.pdf", DEPT);
  await expectStatus(sheet(page), "EXTRACTED");
  const id = openedDocumentId(page);
  const link = await submitForApproval(page);

  const approverContext = await browser.newContext();
  const approver = await approverContext.newPage();
  await approver.goto(link);
  await decide(approver, "approve");
  await approverContext.close();

  await openDocument(page, id);
  await expectStatus(sheet(page), "POSTED");
});

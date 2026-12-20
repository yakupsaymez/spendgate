import { defineConfig, devices } from "@playwright/test";
import { assertTestDatabaseName } from "./tests/db-guard";

// Dedicated ports so E2E never collides with `dev:server` (3000) / `dev:client` (5175).
const API_PORT = 3100;
const WEB_PORT = 5174;
export const E2E_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
export const E2E_STORAGE_DIR = "var/storage/spendgate_test";
// AC6.4: the webServer migrates and seeds before globalSetup runs, so the guard must fire here.
assertTestDatabaseName(E2E_DATABASE_URL);

// Same credentials as tests/auth.test.ts so the idempotent seed is order-independent.
export const E2E_OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
export const E2E_FINANCE = { email: "finance@test.local", password: "finance-pass-123" };

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // AC13B.1: scripts/check-skips.mjs --playwright compares this report with tests/skip-allowlist.json.
  reporter: [
    ["list"],
    ["json", { outputFile: "var/reports/playwright.json" }],
    ...(process.env.CI ? [["html", { open: "never" }] as const] : []),
  ],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure" },
  // AC14.3: `seed` rebuilds the seeded state before `chromium`; `first-run` is its teardown, so it
  // runs after `chromium` (red or green) on a database it empties to migrations + production seed.
  projects: [
    { name: "seed", testMatch: /seed\.spec\.ts$/, teardown: "first-run" },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["seed"],
      testIgnore: [/seed\.spec\.ts$/, /first-run\.spec\.ts$/],
    },
    { name: "first-run", use: { ...devices["Desktop Chrome"] }, testMatch: /first-run\.spec\.ts$/ },
  ],
  webServer: [
    {
      // AC12.4: the gate runs on its own after migrate, so a drifted spendgate_test stops E2E with
      // the migration names before any browser starts (the API would refuse to start anyway).
      command:
        "tsx src/db/migrate.ts && tsx src/db/check-migrations.ts && tsx src/db/seed.ts && tsx src/server/index.ts",
      // 401 from an unauthenticated /auth/me proves the API is up.
      url: `http://localhost:${API_PORT}/auth/me`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: E2E_DATABASE_URL,
        PORT: String(API_PORT),
        NODE_ENV: "test",
        // Slice 9: uploaded files of spendgate_test only; global-setup empties it (name-guarded).
        FILE_STORAGE_DIR: E2E_STORAGE_DIR,
        SEED_OPERATOR_EMAIL: E2E_OPERATOR.email,
        SEED_OPERATOR_PASSWORD: E2E_OPERATOR.password,
        SEED_FINANCE_EMAIL: E2E_FINANCE.email,
        SEED_FINANCE_PASSWORD: E2E_FINANCE.password,
        // E2E always runs on the demo FakeLLMAdapter; developer shell keys must never leak in.
        LLM_ADAPTER: "fake",
        ANTHROPIC_API_KEY: "",
        ANTHROPIC_MODEL: "",
        // AC15.10: the G15.3 recipient of every derived e-Fatura fixture.
        COMPANY_TAX_ID: "1234567890",
        // Slice 11: the browser's Origin through the Vite proxy; NODE_ENV=test captures email.
        APP_ORIGIN: `http://localhost:${WEB_PORT}`,
        TRUST_PROXY: "false",
        SMTP_HOST: "",
        // ADR-0016 §9: specs sign their e-Fatura XML with the repository's test root.
        SIGNATURE_TEST_ROOT_FILE: "tests/fixtures/einvoice/signing/test-root.pem",
      },
    },
    {
      command: `vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});

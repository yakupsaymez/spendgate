import { test as setup } from "@playwright/test";
import { E2E_DATABASE_URL, E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { createDb } from "../src/db/client";
import { seed } from "../src/db/seed";
import { assertTestDatabaseName, truncateTestTables } from "../tests/db-guard";

/**
 * The `chromium` project's starting state, rebuilt on every run whatever the `first-run` teardown
 * (or an aborted run) left behind: the same idempotent seed the API runs at start (AC6.4 guards).
 */
setup("seed: the users and the Operations department every chromium spec expects", async () => {
  assertTestDatabaseName(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    await truncateTestTables(db, ["users", "departments", "documents", "budget_envelopes"]);
    await seed(db, { operator: E2E_OPERATOR, finance: E2E_FINANCE });
  } finally {
    await close();
  }
});

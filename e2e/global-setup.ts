import { E2E_DATABASE_URL } from "../playwright.config";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { assertTestDatabaseName, truncateTestTables } from "../tests/db-guard";

/** Every E2E run starts without documents or envelopes, so fixed demo invoice keys never collide across runs (D2). */
export default async function globalSetup(): Promise<void> {
  assertTestDatabaseName(E2E_DATABASE_URL);
  await runMigrations(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    await truncateTestTables(db, ["documents", "budget_envelopes"]);
  } finally {
    await close();
  }
}

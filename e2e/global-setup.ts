import { rmSync } from "node:fs";
import { basename } from "node:path";
import { E2E_DATABASE_URL, E2E_STORAGE_DIR } from "../playwright.config";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { assertTestDatabaseName, truncateTestTables } from "../tests/db-guard";

/** Every E2E run starts without documents or envelopes, so fixed demo invoice keys never collide across runs (D2). */
export default async function globalSetup(): Promise<void> {
  assertTestDatabaseName(E2E_DATABASE_URL);
  // The file store follows the database: only a *_test store may ever be emptied (AC6.4).
  if (!basename(E2E_STORAGE_DIR).endsWith("_test")) {
    throw new Error(`refusing to empty a non-test file store: ${E2E_STORAGE_DIR}`);
  }
  rmSync(E2E_STORAGE_DIR, { recursive: true, force: true });
  await runMigrations(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    await truncateTestTables(db, ["documents", "budget_envelopes"]);
  } finally {
    await close();
  }
}

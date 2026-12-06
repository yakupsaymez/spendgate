import { sql } from "drizzle-orm";
import { E2E_DATABASE_URL } from "../playwright.config";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";

/** Every E2E run starts without documents or envelopes, so fixed demo invoice keys never collide across runs (D2). */
export default async function globalSetup(): Promise<void> {
  const name = new URL(E2E_DATABASE_URL).pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`refusing to reset non-test database: ${name}`);
  await runMigrations(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    await db.execute(sql`TRUNCATE documents, budget_envelopes CASCADE`);
  } finally {
    await close();
  }
}

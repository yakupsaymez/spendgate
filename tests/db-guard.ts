import { sql } from "drizzle-orm";
import type { Db } from "../src/db/client";

const TEST_NAME = /_test$/;
const TABLE_NAME = /^[a-z_]+$/;

/** AC6.4: test runners may only ever point at a database whose name ends in `_test`. */
export function assertTestDatabaseName(url: string): void {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!TEST_NAME.test(name)) throw new Error(`refusing to use non-test database: ${name}`);
}

/**
 * The only way tests wipe tables. Checks the database the connection is really on, not the URL
 * text, so a misrouted connection can never empty spendgate_dev.
 */
export async function truncateTestTables(db: Db, tables: readonly string[]): Promise<void> {
  const bad = tables.find((t) => !TABLE_NAME.test(t));
  if (bad !== undefined || tables.length === 0) throw new Error(`invalid table name: ${bad}`);
  const [row] = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
  if (!row || !TEST_NAME.test(row.name)) {
    throw new Error(`refusing to truncate non-test database: ${row?.name}`);
  }
  await db.execute(sql.raw(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`));
}

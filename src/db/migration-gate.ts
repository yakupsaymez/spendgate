import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import {
  type AppliedMigration,
  classifyMigrations,
  describeDrift,
  inSync,
  type JournalMigration,
  type MigrationDrift,
} from "../domain/migration-gate";
import { SafeMessageError } from "../server/log-safe";
import { databaseUrl } from "./client";

const MIGRATIONS_FOLDER = "drizzle";

type Journal = { entries: { tag: string; when: number }[] };

/** Same bytes and hash as drizzle's readMigrationFiles: sha256 of the whole .sql file. */
export async function readJournal(folder = MIGRATIONS_FOLDER): Promise<JournalMigration[]> {
  const journal = JSON.parse(
    await readFile(join(folder, "meta", "_journal.json"), "utf8"),
  ) as Journal;
  return Promise.all(
    journal.entries.map(async ({ tag, when }) => {
      const query = await readFile(join(folder, `${tag}.sql`), "utf8");
      return { tag, when, hash: createHash("sha256").update(query).digest("hex") };
    }),
  );
}

/** Read-only; a database without the drizzle table (never migrated) has applied nothing. */
async function readApplied(sql: postgres.Sql): Promise<AppliedMigration[]> {
  const [table] = await sql<{ exists: boolean }[]>`
    SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists`;
  if (!table?.exists) return [];
  const rows = await sql<{ hash: string; created_at: string | null }[]>`
    SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id`;
  return rows.map((r) => ({ hash: r.hash, createdAt: Number(r.created_at) }));
}

export async function checkMigrations(
  url: string = databaseUrl(),
  folder = MIGRATIONS_FOLDER,
): Promise<{ drift: MigrationDrift; database: string }> {
  const journal = await readJournal(folder);
  const sql = postgres(url, { onnotice: () => {}, max: 1 });
  try {
    const [db] = await sql<{ name: string }[]>`SELECT current_database() AS name`;
    return { drift: classifyMigrations(journal, await readApplied(sql)), database: db?.name ?? "" };
  } finally {
    await sql.end();
  }
}

/** AC12.4: throws a message naming every out-of-step migration by its journal tag. */
export async function assertMigrationsApplied(url: string = databaseUrl()): Promise<void> {
  const { drift, database } = await checkMigrations(url);
  // AC20.2: journal tags and the configured database name only, so the message may be logged.
  if (!inSync(drift)) throw new SafeMessageError(describeDrift(drift, database));
}

import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb, ensureDatabase } from "./client";

export async function runMigrations(url?: string): Promise<void> {
  await ensureDatabase(url);
  const { db, close } = createDb(url);
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await runMigrations();
  console.log("migrations applied");
}

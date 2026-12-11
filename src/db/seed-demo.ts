import { eq, inArray, sql } from "drizzle-orm";
import { periodOf } from "../domain/budget";
import { createBlobStore, defaultStorageRoot } from "../server/blob-store";
import { persistExtraction } from "../server/document-store";
import { demoInvoice } from "../server/llm/extractor";
import { createDb, type Db, databaseUrl } from "./client";
import { runMigrations } from "./migrate";
import { budgetEnvelopes, departments, documents, users } from "./schema";
import { type SeedCredentials, seed } from "./seed";
import { assertDemoDatabase, runDemoSeed } from "./seed-demo-set";

const DEMO_DEPARTMENTS = [
  { name: "Operations", approverEmail: "approver@spendgate.local" },
  { name: "Facilities", approverEmail: "facilities-approver@spendgate.local" },
];
const DEMO_LIMIT_MINOR = 5_000_000;

/** Europe/Istanbul calendar date (`YYYY-MM-DD`) of `now`; a UTC date is wrong for 21:00–24:00 UTC. */
function istanbulDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * AC6.4: idempotent demo data for spendgate_dev. Users and departments skip existing rows, the
 * current Istanbul-month envelope is only created when missing (a limit edited in the UI is kept),
 * and each demo invoice is added once, keyed by file name, through the real domain gate.
 */
export async function seedDemo(db: Db, creds: SeedCredentials, now: Date): Promise<void> {
  await seed(db, creds);
  await db.insert(departments).values(DEMO_DEPARTMENTS).onConflictDoNothing({
    target: departments.name,
  });

  const today = istanbulDate(now);
  const depts = await db
    .select({ id: departments.id })
    .from(departments)
    .where(
      inArray(
        departments.name,
        DEMO_DEPARTMENTS.map((d) => d.name),
      ),
    );
  await db
    .insert(budgetEnvelopes)
    .values(
      depts.map((d) => ({
        departmentId: d.id,
        period: periodOf(today),
        limitMinor: DEMO_LIMIT_MINOR,
      })),
    )
    .onConflictDoNothing({ target: [budgetEnvelopes.departmentId, budgetEnvelopes.period] });

  const [operator] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, creds.operator.email.toLowerCase()));
  const [ops] = await db
    .select({ id: departments.id })
    .from(departments)
    .where(eq(departments.name, "Operations"));
  if (!operator || !ops) throw new Error("seed did not create the operator or Operations");

  const demos = [
    ["demo-extracted.pdf", demoInvoice("SEEDDEMO-0001", 5_000, "TRY", today)],
    ["demo-arithmetic.pdf", demoInvoice("SEEDDEMO-0002", 5_002, "TRY", today)],
    ["demo-usd.pdf", demoInvoice("SEEDDEMO-0003", 5_000, "USD", today)],
  ] as const;
  const existing = await db
    .select({ fileName: documents.fileName })
    .from(documents)
    .where(
      inArray(
        documents.fileName,
        demos.map(([f]) => f),
      ),
    );
  const seen = new Set(existing.map((d) => d.fileName));
  for (const [fileName, raw] of demos) {
    if (seen.has(fileName)) continue;
    const base = {
      departmentId: ops.id,
      uploadedBy: operator.id,
      fileName,
      source: "LLM" as const,
    };
    const persisted = await persistExtraction(db, base, { ok: true, raw });
    if (!persisted.ok) throw new Error(`demo department is ${persisted.error}`);
  }
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Demo passwords are only acceptable on a local database; anywhere else SEED_* must be set. */
export function credential(name: string, localDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (!LOCAL_HOSTS.has(new URL(databaseUrl()).hostname)) throw new Error(`Missing env: ${name}`);
  return localDefault;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // AC6.4: refuse by name before migrations may create or alter any database.
  assertDemoDatabase(decodeURIComponent(new URL(databaseUrl()).pathname.slice(1)));
  await runMigrations();
  const { db, close } = createDb();
  try {
    // AC6.4: the database the connection really is on, not the URL text.
    const [row] = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    assertDemoDatabase(row?.name ?? "");
    const creds = {
      operator: {
        email: credential("SEED_OPERATOR_EMAIL", "operator@spendgate.local"),
        password: credential("SEED_OPERATOR_PASSWORD", "change-me-operator"),
      },
      finance: {
        email: credential("SEED_FINANCE_EMAIL", "finance@spendgate.local"),
        password: credential("SEED_FINANCE_PASSWORD", "change-me-finance"),
      },
    };
    const now = new Date();
    await seedDemo(db, creds, now);
    await runDemoSeed(
      db,
      creds,
      now,
      createBlobStore(defaultStorageRoot(process.env, databaseUrl())),
    );
    console.log(`demo seed applied to ${new URL(databaseUrl()).pathname.slice(1)}`);
  } finally {
    await close();
  }
}

import { asc, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { budgetEnvelopes, documents } from "../src/db/schema";
import { seedDemo } from "../src/db/seed-demo";
import { truncateTestTables } from "./db-guard";

const CREDS = {
  operator: { email: "operator@test.local", password: "operator-pass-123" },
  finance: { email: "finance@test.local", password: "finance-pass-123" },
};
// 22:30 UTC on 30 Nov is already 01:30 on 1 Dec in Europe/Istanbul (UTC+3).
const NOW = new Date("2026-11-30T22:30:00Z");

let conn: ReturnType<typeof createDb>;

beforeAll(async () => {
  await runMigrations();
  conn = createDb();
  await truncateTestTables(conn.db, ["sessions", "users", "departments", "documents"]);
});

afterAll(async () => {
  await conn.close();
});

async function counts() {
  const [row] = await conn.db.execute<Record<string, number>>(sql`SELECT
    (SELECT count(*)::int FROM users) AS users,
    (SELECT count(*)::int FROM departments) AS departments,
    (SELECT count(*)::int FROM budget_envelopes) AS envelopes,
    (SELECT count(*)::int FROM documents) AS documents,
    (SELECT count(*)::int FROM document_lines) AS lines,
    (SELECT count(*)::int FROM audit_events) AS audit`);
  return row;
}

describe("npm run db:seed:demo (AC6.4)", () => {
  it("is idempotent and covers EXTRACTED, ARITHMETIC_MISMATCH and USD quarantine", async () => {
    await seedDemo(conn.db, CREDS, NOW);
    const first = await counts();
    await seedDemo(conn.db, CREDS, NOW);
    expect(await counts()).toEqual(first);

    const docs = await conn.db
      .select({
        fileName: documents.fileName,
        status: documents.status,
        reason: documents.quarantineReason,
        invoiceDate: documents.invoiceDate,
      })
      .from(documents)
      .orderBy(asc(documents.fileName));
    expect(docs.map(({ fileName, status, reason }) => [fileName, status, reason])).toEqual([
      ["demo-arithmetic.pdf", "QUARANTINED", "ARITHMETIC_MISMATCH"],
      ["demo-extracted.pdf", "EXTRACTED", null],
      ["demo-usd.pdf", "QUARANTINED", "UNSUPPORTED_CONTENT"],
    ]);
    for (const d of docs) expect(d.invoiceDate?.startsWith("2026-12-")).toBe(true);
  });

  it("uses the Europe/Istanbul calendar month for envelopes, not UTC", async () => {
    const envs = await conn.db.select({ period: budgetEnvelopes.period }).from(budgetEnvelopes);
    expect(envs.length).toBeGreaterThan(0);
    expect(new Set(envs.map((e) => e.period))).toEqual(new Set(["2026-12"]));
  });
});

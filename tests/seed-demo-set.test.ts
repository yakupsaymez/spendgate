import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { seed } from "../src/db/seed";
import { assertDemoDatabase, runDemoSeed } from "../src/db/seed-demo-set";
import { createBlobStore } from "../src/server/blob-store";
import { listEnvelopeLedgers } from "../src/server/budget-read";
import { listDesk } from "../src/server/desk-store";
import { truncateTestTables } from "./db-guard";

const CREDS = {
  operator: { email: "operator@test.local", password: "operator-pass-123" },
  finance: { email: "finance@test.local", password: "finance-pass-123" },
};
const NOW = new Date("2026-12-07T09:00:00Z");

let conn: ReturnType<typeof createDb>;
// Slice 9: the seed stores real files; a temporary store keeps spendgate_dev's untouched.
const blobRoot = mkdtempSync(join(tmpdir(), "spendgate-seed-blobs-"));
const blobs = createBlobStore(blobRoot);

beforeAll(async () => {
  await runMigrations();
  conn = createDb();
  await truncateTestTables(conn.db, ["sessions", "users", "departments", "documents"]);
  await seed(conn.db, CREDS);
});

afterAll(async () => {
  await conn.close();
  rmSync(blobRoot, { recursive: true, force: true });
});

const counts = async () =>
  (
    await conn.db.execute<Record<string, number>>(sql`SELECT
      (SELECT count(*)::int FROM documents) AS documents,
      (SELECT count(*)::int FROM audit_events) AS audit,
      (SELECT count(*)::int FROM reservations) AS reservations,
      (SELECT count(*)::int FROM ledger_entries) AS ledger,
      (SELECT count(*)::int FROM budget_envelopes) AS envelopes`)
  )[0];

describe("rich demo set for live review (A7)", () => {
  it("covers every status, every quarantine reason and both budget stops, through the real routes", async () => {
    await runDemoSeed(conn.db, CREDS, NOW, blobs);
    const rows = await listDesk(conn.db, NOW);
    expect(rows.length).toBeGreaterThanOrEqual(38);
    expect(new Set(rows.map((r) => r.status))).toEqual(
      new Set([
        "EXTRACTED",
        "QUARANTINED",
        "RESERVED",
        "POSTED",
        "REJECTED",
        "EXPIRED",
        "REVERSED",
        "DISCARDED",
      ]),
    );
    expect(new Set(rows.map((r) => r.quarantineReason).filter(Boolean))).toEqual(
      new Set(["PARSE_FAILED", "UNSUPPORTED_CONTENT", "ARITHMETIC_MISMATCH", "DUPLICATE_CONFLICT"]),
    );
    expect(rows.filter((r) => r.manuallyCorrected).length).toBeGreaterThanOrEqual(3);
    // Every demo-set upload is its own real PDF (one stored file per document, none refused).
    const [files] = await conn.db.execute<{ n: number; d: number }>(sql`SELECT
      count(*)::int AS n, count(DISTINCT file_sha256)::int AS d FROM documents
      WHERE file_name LIKE 'demo-set-%'`);
    expect(files?.n).toBe(rows.length);
    expect(files?.d).toBe(files?.n);
    const kinds = new Set(rows.map((r) => r.precheck?.kind).filter(Boolean));
    expect(kinds).toEqual(new Set(["OK", "SHORT", "NO_ENVELOPE"]));
    // One approval inside its last six hours, so the urgent countdown is on screen.
    const soon = rows.filter(
      (r) =>
        r.status === "RESERVED" &&
        r.expiresAt &&
        Date.parse(r.expiresAt) - NOW.getTime() < 6 * 3_600_000,
    );
    expect(soon).toHaveLength(1);
    expect(new Set(rows.map((r) => r.departmentName)).size).toBe(4);
    expect(new Set(rows.map((r) => r.period).filter(Boolean)).size).toBe(3);
    const ledgers = await listEnvelopeLedgers(conn.db);
    expect(ledgers.flatMap((l) => l.reversals).length).toBeGreaterThanOrEqual(2);
  });

  it("is idempotent: a second run adds nothing", async () => {
    const before = await counts();
    await runDemoSeed(conn.db, CREDS, NOW, blobs);
    expect(await counts()).toEqual(before);
  });

  it("only ever writes to spendgate_dev from the CLI", () => {
    expect(() => assertDemoDatabase("spendgate_dev")).not.toThrow();
    for (const name of ["spendgate_test", "spendgate", "postgres"]) {
      expect(() => assertDemoDatabase(name)).toThrow(/spendgate_dev/);
    }
  });
});

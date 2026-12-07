import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0003 §5: Slice 11's outbox delivery expand → backfill → contract, each phase on its own.
const LEGACY = "0014_period_close";
const EXPAND = "0015_outbox_delivery_expand";
const BACKFILL = "0016_outbox_delivery_backfill";
const CONTRACT = "0017_outbox_delivery_contract";
const RAW = `/approve/${"Z".repeat(43)}`;

type Journal = { entries: { tag: string }[] };
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as Journal;

const target = new URL(databaseUrl());
target.pathname = "/spendgate_migration_test";
const admin = new URL(databaseUrl());
admin.pathname = "/postgres";

let sql: postgres.Sql;
const tmpDirs: string[] = [];

async function migrateTo(tag: string) {
  const idx = journal.entries.findIndex((e) => e.tag === tag);
  expect(idx, `migration ${tag} exists`).toBeGreaterThanOrEqual(0);
  const dir = mkdtempSync(join(tmpdir(), "spendgate-migrations-"));
  tmpDirs.push(dir);
  const entries = journal.entries.slice(0, idx + 1);
  for (const e of entries) cpSync(`drizzle/${e.tag}.sql`, join(dir, `${e.tag}.sql`));
  cpSync("drizzle/meta", join(dir, "meta"), { recursive: true });
  writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  await migrate(drizzle(sql), { migrationsFolder: dir });
}

async function pgCode(query: Promise<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (err) {
    for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
      const code = (e as { code?: unknown }).code;
      if (typeof code === "string") return code;
    }
  }
  return undefined;
}

/** A pre-Slice 11 outbox row: no token reference, raw link in the body. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', 'approver@test.local') RETURNING id`;
  const [doc] = await sql`INSERT INTO documents (status, department_id, uploaded_by, file_name)
    VALUES ('QUARANTINED', ${dept?.id}, ${user?.id}, 'legacy.pdf') RETURNING id`;
  await sql`INSERT INTO outbox_messages (kind, document_id, recipient, body)
    VALUES ('APPROVAL_LINK', ${doc?.id}, 'approver@test.local', ${`Onay bekleyen fatura L1: ${RAW}`})`;
  return { documentId: doc?.id as string };
}

const outbox = () => sql`SELECT approval_token_id, sent_at, attempt_count, last_error,
  next_attempt_at, body FROM outbox_messages`;

beforeEach(async () => {
  const root = postgres(admin.toString(), { onnotice: () => {} });
  try {
    await root.unsafe(`DROP DATABASE IF EXISTS "spendgate_migration_test" WITH (FORCE)`);
    await root.unsafe(`CREATE DATABASE "spendgate_migration_test"`);
  } finally {
    await root.end();
  }
  sql = postgres(target.toString(), { onnotice: () => {} });
});

afterEach(async () => {
  await sql.end();
});

afterAll(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true });
});

describe("ADR-0003 outbox delivery expand → backfill → contract (0015–0017)", () => {
  it("expand adds the delivery columns and a nullable token FK without touching the body", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(EXPAND);
    const [row] = await outbox();
    expect(row?.approval_token_id).toBeNull();
    expect(row?.sent_at).toBeNull();
    expect(row?.attempt_count).toBe(0);
    expect(row?.last_error).toBeNull();
    expect(row?.next_attempt_at).not.toBeNull();
    expect(row?.body).toContain(RAW);
  });

  it("backfill closes token-less rows as LEGACY_PRE_V2, unsent and redacted; idempotent", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(BACKFILL);
    const rows = await outbox();
    const [row] = rows;
    expect(row?.last_error).toBe("LEGACY_PRE_V2");
    expect(row?.next_attempt_at).toBeNull();
    expect(row?.sent_at).toBeNull();
    expect(row?.body).not.toContain(RAW);
    expect(row?.body).toContain("L1");
    for (const stmt of readFileSync(`drizzle/${BACKFILL}.sql`, "utf8").split(
      "--> statement-breakpoint",
    )) {
      await sql.unsafe(stmt);
    }
    expect(await outbox()).toEqual(rows);
  });

  it("contract keeps legacy rows and rejects a token-less non-legacy row or a negative count", async () => {
    await migrateTo(LEGACY);
    const { documentId } = await seedLegacy();
    await migrateTo(CONTRACT);
    expect(await outbox()).toHaveLength(1);
    expect(
      await pgCode(sql`INSERT INTO outbox_messages (kind, document_id, recipient, body)
        VALUES ('APPROVAL_LINK', ${documentId}, 'a@test.local', 'x')`),
    ).toBe("23514");
    expect(await pgCode(sql`UPDATE outbox_messages SET attempt_count = -1`)).toBe("23514");
    expect(await pgCode(sql`UPDATE outbox_messages SET attempt_count = NULL`)).toBe("23502");
  });
});

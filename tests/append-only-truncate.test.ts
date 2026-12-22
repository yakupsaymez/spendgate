import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { takeBackup } from "../src/db/backup-snapshot";
import { type Db, databaseUrl } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { assertTestDatabaseName, truncateTestTables } from "./db-guard";

// AC23C.1 (#99), AC23C.2 (#92). One connection, so a setting that leaked out of
// `truncateTestTables` would be visible to the next statement of the same session.
const APPEND_ONLY = ["ledger_entries", "audit_events", "admin_events"] as const;
const ROOTS = ["sessions", "users", "departments", "documents"] as const;
const PROBE = "spendgate_truncate_probe";

const urlFor = (name: string) => {
  const u = new URL(databaseUrl());
  u.pathname = `/${name}`;
  return u.toString();
};

let sql: postgres.Sql;
let db: Db;

const count = async (table: string): Promise<number> => {
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(table)}`;
  return row?.n ?? -1;
};
const counts = () => Promise.all(APPEND_ONLY.map(count));

/** One row in each append-only table, written with the triggers in force. */
async function fillAppendOnly() {
  await sql`
    WITH u AS (
      INSERT INTO users (email, password_hash, role)
      VALUES ('truncate@test.local', 'x', 'FINANCE') RETURNING id
    ), dep AS (
      INSERT INTO departments (name, approver_email)
      VALUES ('Truncate', 'truncate-approver@test.local') RETURNING id
    ), doc AS (
      INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by, file_name, source)
      SELECT 'QUARANTINED', 'UNSUPPORTED_CONTENT', dep.id, u.id, 't.pdf', 'LLM' FROM dep, u
      RETURNING id
    ), env AS (
      INSERT INTO budget_envelopes (department_id, period, limit_minor)
      SELECT id, '2026-12', 1000 FROM dep RETURNING id
    ), led AS (
      INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind)
      SELECT env.id, doc.id, 100, 'POSTING' FROM env, doc
    ), aud AS (
      INSERT INTO audit_events (document_id, event) SELECT id, 'QUARANTINED' FROM doc
    )
    INSERT INTO admin_events (actor_id, subject_kind, subject_id, event)
    SELECT id, 'USER', id, 'USER_CREATED' FROM u`;
}

const rejectionOf = (table: string) => new RegExp(`${table} is append-only: TRUNCATE`);
const anyRejection = /is append-only: TRUNCATE is not allowed/;

beforeAll(async () => {
  await runMigrations();
  sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  db = drizzle(sql, { schema });
});

beforeEach(async () => {
  await truncateTestTables(db, ROOTS);
});

afterAll(async () => {
  await truncateTestTables(db, ROOTS);
  await sql.end();
});

describe("append-only tables reject TRUNCATE (AC23C.1)", () => {
  it.each(APPEND_ONLY)("rejects TRUNCATE %s and keeps the rows", async (table) => {
    await fillAppendOnly();
    await expect(sql`TRUNCATE ${sql(table)}`).rejects.toThrow(rejectionOf(table));
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it.each(APPEND_ONLY)("rejects TRUNCATE %s when the table is empty", async (table) => {
    expect(await counts()).toEqual([0, 0, 0]);
    await expect(sql`TRUNCATE ${sql(table)}`).rejects.toThrow(rejectionOf(table));
  });

  it.each(["documents", "users"])(
    "rejects TRUNCATE %s CASCADE and keeps the rows",
    async (table) => {
      await fillAppendOnly();
      await expect(sql`TRUNCATE ${sql(table)} CASCADE`).rejects.toThrow(anyRejection);
      expect(await counts()).toEqual([1, 1, 1]);
      expect(await count(table)).toBe(1);
    },
  );
});

describe("truncateTestTables leaves the guard in force (AC23C.1, K23C.2)", () => {
  const expectGuarded = async () => {
    const [role] = await sql`SHOW session_replication_role`;
    expect(role?.session_replication_role).toBe("origin");
    const disabled = await sql`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'O'`;
    expect(disabled.map((r) => r.tgname)).toEqual([]);
    for (const table of APPEND_ONLY) {
      await expect(sql`TRUNCATE ${sql(table)}`).rejects.toThrow(rejectionOf(table));
    }
  };

  it("empties the tables, then the same session is rejected again", async () => {
    await fillAppendOnly();
    await truncateTestTables(db, ROOTS);
    expect(await counts()).toEqual([0, 0, 0]);
    await expectGuarded();
  });

  it("a cleanup that fails halfway keeps the rows and the guard", async () => {
    await fillAppendOnly();
    await expect(truncateTestTables(db, ["documents", "no_such_table"])).rejects.toThrow();
    expect(await counts()).toEqual([1, 1, 1]);
    await expectGuarded();
  });

  it("does not work on a database whose name does not end in _test", async () => {
    const admin = postgres(urlFor("postgres"), { onnotice: () => {} });
    try {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${PROBE}" WITH (FORCE)`);
      await runMigrations(urlFor(PROBE));
      const probe = postgres(urlFor(PROBE), { max: 1, onnotice: () => {} });
      try {
        await probe`INSERT INTO departments (name, approver_email) VALUES ('Keep', 'k@test.local')`;
        await expect(
          truncateTestTables(drizzle(probe, { schema }), ["departments"]),
        ).rejects.toThrow(/refusing/);
        const [role] = await probe`SHOW session_replication_role`;
        expect(role?.session_replication_role).toBe("origin");
        expect((await probe`SELECT name FROM departments`).map((r) => r.name)).toEqual(["Keep"]);
        await expect(probe`TRUNCATE departments CASCADE`).rejects.toThrow(anyRejection);
      } finally {
        await probe.end();
      }
    } finally {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${PROBE}" WITH (FORCE)`);
      await admin.end();
    }
  });
});

describe("a backup without a TRUNCATE guard is refused (AC23C.1, ADR-0007 §9)", () => {
  const TOC_DB = "spendgate_toc_probe_test";
  const maintenance = async (...statements: string[]) => {
    assertTestDatabaseName(urlFor(TOC_DB));
    const admin = postgres(urlFor("postgres"), { max: 1, onnotice: () => {} });
    try {
      for (const statement of statements) await admin.unsafe(statement);
    } finally {
      await admin.end();
    }
  };
  const drop = `DROP DATABASE IF EXISTS "${TOC_DB}" WITH (FORCE)`;
  let work = "";
  const backup = (name: string) => {
    const storageRoot = join(work, "store");
    mkdirSync(storageRoot, { recursive: true });
    return takeBackup({
      url: urlFor(TOC_DB),
      storageRoot,
      outDir: join(work, name),
      lockWaitMs: 0,
    });
  };

  beforeEach(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-toc-"));
    await maintenance(drop);
    await runMigrations(urlFor(TOC_DB));
  });
  afterEach(async () => {
    rmSync(work, { recursive: true, force: true });
    await maintenance(drop);
  });

  it("accepts the dump of a fully migrated database", async () => {
    expect((await backup("full")).status).toBe("complete");
  }, 30_000);

  it.each(APPEND_ONLY)(
    "refuses the dump when %s lost its TRUNCATE trigger",
    async (table) => {
      const probe = postgres(urlFor(TOC_DB), { max: 1, onnotice: () => {} });
      try {
        await probe.unsafe(`DROP TRIGGER "${table}_no_truncate" ON "${table}"`);
      } finally {
        await probe.end();
      }
      await expect(backup("missing")).rejects.toThrow(
        `dump is missing: TRIGGER public ${table} ${table}_no_truncate`,
      );
    },
    30_000,
  );
});

describe("approval_tokens indexes (AC23C.2)", () => {
  it("has a plain btree on reservation_id and keeps the usable-role index unchanged", async () => {
    const rows = await sql<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'approval_tokens'`;
    const defs = Object.fromEntries(rows.map((r) => [r.indexname, r.indexdef]));
    expect(defs.approval_tokens_usable_role_idx).toBe(
      "CREATE UNIQUE INDEX approval_tokens_usable_role_idx ON public.approval_tokens USING btree (reservation_id, approver_role) WHERE (consumed_at IS NULL)",
    );
    expect(defs.approval_tokens_reservation_idx).toBe(
      "CREATE INDEX approval_tokens_reservation_idx ON public.approval_tokens USING btree (reservation_id)",
    );
  });
});

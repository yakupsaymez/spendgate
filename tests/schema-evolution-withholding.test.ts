import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0003 §5: Slice 10's expand → backfill → contract, each phase applied on its own.
const LEGACY = "0010_document_file";
const EXPAND = "0011_withholding_expand";
const BACKFILL = "0012_withholding_backfill";
const CONTRACT = "0013_withholding_contract";

type Journal = { entries: { tag: string }[] };
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as Journal;

const target = new URL(databaseUrl());
target.pathname = "/spendgate_migration_test";
const admin = new URL(databaseUrl());
admin.pathname = "/postgres";

let sql: postgres.Sql;
const tmpDirs: string[] = [];

/** Migrates the scratch DB up to and including `tag` using a journal cut at that tag. */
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

/** Pre-Slice 10 rows: a POSTED document with a line and an unparsed (PARSE_FAILED) one. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', 'approver@test.local') RETURNING id`;
  const [posted] = await sql`
    INSERT INTO documents (status, department_id, uploaded_by, file_name, supplier_tax_id,
      invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor)
    VALUES ('POSTED', ${dept?.id}, ${user?.id}, 'legacy.pdf', '1234567890', 'LEG1', 'LEG1',
      '2026-11-01', 'TRY', 100000, 20000, 120000)
    RETURNING id`;
  await sql`INSERT INTO document_lines (document_id, position, description, quantity_milli,
      unit_price_minor, discount_minor, vat_rate, net_minor_read, vat_minor_read, net_minor, vat_minor)
    VALUES (${posted?.id}, 0, 'Item', 1000, 100000, 0, 20, 100000, 20000, 100000, 20000)`;
  await sql`INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by, file_name)
    VALUES ('QUARANTINED', 'PARSE_FAILED', ${dept?.id}, ${user?.id}, 'broken.pdf')`;
  return { postedId: posted?.id as string };
}

const amounts = () => sql`SELECT status, document_discount_minor AS d, withheld_vat_minor AS w,
  payable_minor AS p, gross_minor AS g FROM documents ORDER BY status`;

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

describe("ADR-0003 withholding expand → backfill → contract (0011–0013)", () => {
  it("expand adds nullable header columns and a fast-default line ratio", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(EXPAND);
    const rows = await amounts();
    for (const r of rows) expect([r.d, r.w, r.p]).toEqual([null, null, null]);
    const [line] = await sql`SELECT withholding_tenths FROM document_lines`;
    expect(line?.withholding_tenths).toBe(0);
  });

  it("backfill sets discount 0, withheld 0, payable = gross; unparsed rows stay NULL; idempotent", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(BACKFILL);
    const rows = await amounts();
    const posted = rows.find((r) => r.status === "POSTED");
    const failed = rows.find((r) => r.status === "QUARANTINED");
    expect([posted?.d, posted?.w, posted?.p]).toEqual(["0", "0", "120000"]);
    expect([failed?.d, failed?.w, failed?.p]).toEqual([null, null, null]);
    for (const stmt of readFileSync(`drizzle/${BACKFILL}.sql`, "utf8").split(
      "--> statement-breakpoint",
    )) {
      await sql.unsafe(stmt);
    }
    expect(await amounts()).toEqual(rows);
  });

  it("contract keeps legacy rows and rejects an inconsistent payable or ratio", async () => {
    await migrateTo(LEGACY);
    const { postedId } = await seedLegacy();
    await migrateTo(CONTRACT);
    expect((await amounts()).length).toBe(2);
    expect(
      await pgCode(sql`UPDATE documents SET payable_minor = 120001 WHERE id = ${postedId}`),
    ).toBe("23514");
    expect(
      await pgCode(
        sql`UPDATE document_lines SET withholding_tenths = 11 WHERE document_id = ${postedId}`,
      ),
    ).toBe("23514");
    expect(
      await pgCode(
        sql`UPDATE document_lines SET withholding_tenths = NULL WHERE document_id = ${postedId}`,
      ),
    ).toBe("23502");
    await sql`UPDATE documents SET withheld_vat_minor = 10000, payable_minor = 110000
      WHERE id = ${postedId}`;
  });
});

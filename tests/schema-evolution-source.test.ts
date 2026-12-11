import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0003 §5 / ADR-0010 §12: Slice 15's expand → backfill → contract, each phase on its own.
const LEGACY = "0017_outbox_delivery_contract";
const EXPAND = "0018_documents_source_expand";
const BACKFILL = "0019_documents_source_backfill";
const CONTRACT = "0020_documents_source_contract";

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

/** The name of the CHECK a query violated, so one test row cannot pass for another rule. */
async function violated(query: Promise<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (err) {
    return (err as { constraint_name?: string }).constraint_name;
  }
  return undefined;
}

let ids = { user: "", dept: "" };

/** Pre-Slice 15 rows: a POSTED LLM document and an unparsed one. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', 'approver@test.local') RETURNING id`;
  ids = { user: user?.id as string, dept: dept?.id as string };
  await sql`
    INSERT INTO documents (status, department_id, uploaded_by, file_name, supplier_tax_id,
      invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor,
      document_discount_minor, withheld_vat_minor, payable_minor)
    VALUES ('POSTED', ${ids.dept}, ${ids.user}, 'legacy.pdf', '1234567890', 'LEG1', 'LEG1',
      '2026-11-01', 'TRY', 100000, 20000, 120000, 0, 0, 120000)`;
  await sql`INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by, file_name)
    VALUES ('QUARANTINED', 'PARSE_FAILED', ${ids.dept}, ${ids.user}, 'broken.pdf')`;
}

const SHA = "ab".repeat(32);
/** A quarantined document with a stored file; `extra` overrides columns. */
function insertQuarantined(extra: Record<string, string | null>) {
  const row = {
    status: "QUARANTINED",
    quarantine_reason: "UNSUPPORTED_CONTENT",
    department_id: ids.dept,
    uploaded_by: ids.user,
    file_name: "x.xml",
    file_sha256: SHA,
    file_mime: "application/xml",
    file_size_bytes: "100",
    file_storage_key: `${SHA.slice(0, 2)}/${SHA}`,
    ...extra,
  };
  return sql`INSERT INTO documents ${sql(row)}`;
}

const sources = () => sql`SELECT file_name, source FROM documents ORDER BY file_name`;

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

describe("ADR-0010 §12 documents.source expand → backfill → contract (0018–0020)", () => {
  it("expand labels legacy rows LLM by the fast default and adds nullable XML columns", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(EXPAND);
    expect(await sources()).toEqual([
      { file_name: "broken.pdf", source: "LLM" },
      { file_name: "legacy.pdf", source: "LLM" },
    ]);
    const [cols] = await sql`SELECT count(*)::int AS n FROM documents
      WHERE supplier_name IS NULL AND einvoice_profile IS NULL AND einvoice_type IS NULL`;
    expect(cols?.n).toBe(2);
    // The widened file type check already accepts a stored XML file.
    await insertQuarantined({ file_name: "expand.xml" });
  });

  it("backfill fills an explicit NULL source with LLM and is idempotent", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(EXPAND);
    await sql`UPDATE documents SET source = NULL WHERE file_name = 'broken.pdf'`;
    await migrateTo(BACKFILL);
    const rows = await sources();
    expect(rows.map((r) => r.source)).toEqual(["LLM", "LLM"]);
    await sql.unsafe(readFileSync(`drizzle/${BACKFILL}.sql`, "utf8"));
    expect(await sources()).toEqual(rows);
  });

  it("contract: no default, the source matches the file type, passed XML carries its header", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(CONTRACT);
    expect((await sources()).length).toBe(2);
    // DROP DEFAULT + NOT NULL: an insert that forgets the source fails.
    expect(
      await pgCode(sql`INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by,
        file_name) VALUES ('QUARANTINED', 'PARSE_FAILED', ${ids.dept}, ${ids.user}, 'no-source.pdf')`),
    ).toBe("23502");
    expect(await violated(insertQuarantined({ source: "OCR" }))).toBe("documents_source_known");
    // Constraint (1), both directions.
    expect(await violated(insertQuarantined({ source: "LLM" }))).toBe(
      "documents_xml_file_has_xml_source",
    );
    expect(
      await violated(insertQuarantined({ source: "EINVOICE_XML", file_mime: "application/pdf" })),
    ).toBe("documents_xml_source_has_xml_file");
    // Constraint (2): a quarantined XML row may lack profile and type (PARSE_FAILED) ...
    await insertQuarantined({ source: "EINVOICE_XML", quarantine_reason: "PARSE_FAILED" });
    // ... a passed one may not.
    const passed = (header: Record<string, string>) =>
      insertQuarantined({
        source: "EINVOICE_XML",
        status: "EXTRACTED",
        quarantine_reason: null,
        supplier_tax_id: "1288331521",
        invoice_no: "SGF2026000000101",
        invoice_no_normalized: "SGF2026000000101",
        invoice_date: "2026-12-01",
        currency: "TRY",
        net_minor: "100",
        vat_minor: "20",
        gross_minor: "120",
        document_discount_minor: "0",
        withheld_vat_minor: "0",
        payable_minor: "120",
        ...header,
      });
    expect(await violated(passed({ einvoice_profile: "TEMELFATURA" }))).toBe(
      "documents_passed_einvoice_header_present",
    );
    await passed({ einvoice_profile: "TEMELFATURA", einvoice_type: "SATIS" });
  });

  it("contract repeats the E1 bounds: codes [A-Z0-9_]{1,64}, supplier name ≤ 256", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(CONTRACT);
    const xml = (extra: Record<string, string>) =>
      insertQuarantined({ source: "EINVOICE_XML", ...extra });
    await xml({
      file_name: "ok.xml",
      einvoice_profile: "TEMELFATURA",
      einvoice_type: "A".repeat(64),
    });
    const codes = "documents_einvoice_codes_bounded";
    expect(await violated(xml({ einvoice_type: "A".repeat(65) }))).toBe(codes);
    expect(await violated(xml({ einvoice_type: "SATİS" }))).toBe(codes);
    expect(await violated(xml({ einvoice_profile: "" }))).toBe(codes);
    await xml({ file_name: "name.xml", supplier_name: "ş".repeat(256) });
    expect(await violated(xml({ supplier_name: "ş".repeat(257) }))).toBe(
      "documents_supplier_name_bounded",
    );
  });
});

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0016 §7, AC23.9: 0028 adds the quarantine reason, 0029 the signature columns (expand-only).
// Both pending files run in one migrator transaction, as on a real upgrade from 0027.
const LEGACY = "0027_file_purge";
const STATUS = "0029_signature_status";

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
let sha = 0;

/** A quarantined e-Fatura row with its own stored file; `extra` overrides columns. */
function insertXml(extra: Record<string, string | null>) {
  sha += 1;
  const hex = sha.toString(16).padStart(64, "0");
  const row = {
    status: "QUARANTINED",
    quarantine_reason: "UNSUPPORTED_CONTENT",
    department_id: ids.dept,
    uploaded_by: ids.user,
    file_name: `x${sha}.xml`,
    source: "EINVOICE_XML",
    file_sha256: hex,
    file_mime: "application/xml",
    file_size_bytes: "100",
    file_storage_key: `${hex.slice(0, 2)}/${hex}`,
    ...extra,
  };
  return sql`INSERT INTO documents ${sql(row)}`;
}

/** Pre-Slice 23 rows: a POSTED LLM document and a quarantined e-Fatura. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', 'approver@test.local') RETURNING id`;
  ids = { user: user?.id as string, dept: dept?.id as string };
  await sql`
    INSERT INTO documents (status, department_id, uploaded_by, file_name, source, supplier_tax_id,
      invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor,
      document_discount_minor, withheld_vat_minor, payable_minor)
    VALUES ('POSTED', ${ids.dept}, ${ids.user}, 'legacy.pdf', 'LLM', '1234567890', 'LEG1', 'LEG1',
      '2026-11-01', 'TRY', 100000, 20000, 120000, 0, 0, 120000)`;
  await insertXml({ file_name: "legacy.xml" });
}

beforeEach(async () => {
  const root = postgres(admin.toString(), { onnotice: () => {} });
  try {
    await root.unsafe(`DROP DATABASE IF EXISTS "spendgate_migration_test" WITH (FORCE)`);
    await root.unsafe(`CREATE DATABASE "spendgate_migration_test"`);
  } finally {
    await root.end();
  }
  sql = postgres(target.toString(), { onnotice: () => {} });
  await migrateTo(LEGACY);
  await seedLegacy();
  await migrateTo(STATUS);
});

afterEach(async () => {
  await sql.end();
});

afterAll(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true });
});

describe("ADR-0016 §7 signature columns (0028–0029)", () => {
  it("AC23.9 rows from before Slice 23 stay NOT_CHECKED with unchanged status", async () => {
    const rows = await sql`SELECT file_name, status, quarantine_reason, signature_status,
      signer_name, signer_id, signer_cert_serial, signature_trust
      FROM documents ORDER BY file_name`;
    expect(rows.map((r) => ({ ...r }))).toEqual([
      {
        file_name: "legacy.pdf",
        status: "POSTED",
        quarantine_reason: null,
        signature_status: "NOT_CHECKED",
        signer_name: null,
        signer_id: null,
        signer_cert_serial: null,
        signature_trust: null,
      },
      {
        file_name: "legacy.xml",
        status: "QUARANTINED",
        quarantine_reason: "UNSUPPORTED_CONTENT",
        signature_status: "NOT_CHECKED",
        signer_name: null,
        signer_id: null,
        signer_cert_serial: null,
        signature_trust: null,
      },
    ]);
  });

  it("accepts the shapes the gate writes", async () => {
    const signer = { signer_name: "A", signer_id: "9000000001", signer_cert_serial: "0A" };
    await insertXml({ quarantine_reason: "SIGNATURE_INVALID", signature_status: "MISSING" });
    await insertXml({ quarantine_reason: "SIGNATURE_INVALID", signature_status: "INVALID" });
    await insertXml({
      quarantine_reason: "SIGNATURE_INVALID",
      signature_status: "UNTRUSTED",
      ...signer,
    });
    await insertXml({ signature_status: "VALID", signature_trust: "TEST", ...signer });
    await insertXml({ quarantine_reason: "PARSE_FAILED", signature_status: "MISSING" });
    const [count] = await sql`SELECT count(*)::int AS n FROM documents`;
    expect(count?.n).toBe(7);
  });

  it("refuses rows that break the signature rules, each by its own CHECK", async () => {
    const pdf = sql`INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by,
      file_name, source, signature_status)
      VALUES ('QUARANTINED', 'PARSE_FAILED', ${ids.dept}, ${ids.user}, 'p.pdf', 'LLM', 'MISSING')`;
    expect(await violated(pdf)).toBe("documents_signature_xml_only");
    expect(
      await violated(
        insertXml({
          quarantine_reason: "SIGNATURE_INVALID",
          signature_status: "VALID",
          signature_trust: "TEST",
        }),
      ),
    ).toBe("documents_signature_reason_status");
    expect(await violated(insertXml({ quarantine_reason: "SIGNATURE_INVALID" }))).toBe(
      "documents_signature_reason_status",
    );
    expect(await violated(insertXml({ signature_status: "MISSING", signer_name: "A" }))).toBe(
      "documents_signer_only_when_signed",
    );
    expect(await violated(insertXml({ signature_status: "VALID" }))).toBe(
      "documents_signature_trust_valid_only",
    );
    expect(
      await violated(insertXml({ signature_status: "UNTRUSTED", signature_trust: "TEST" })),
    ).toBe("documents_signature_trust_valid_only");
    expect(await violated(insertXml({ signature_status: "VALID", signature_trust: "OTHER" }))).toBe(
      "documents_signature_trust_valid_only",
    );
  });
});

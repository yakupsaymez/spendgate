import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0003: each Expand → Backfill → Contract phase is applied on its own against legacy data.
const LEGACY = "0004_sla_and_reversal";
const EXPAND = "0005_currency_expand";
const BACKFILL = "0006_currency_backfill";
const CONTRACT = "0007_currency_contract";
const INVOICE_KEY = "0008_invoice_key_collate_c";
const ACCOUNTS = "0009_user_disable_department_archive";
const DOCUMENT_FILE = "0010_document_file";
const MONEY_TABLES = ["budget_envelopes", "reservations", "ledger_entries"] as const;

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
    // drizzle's migrator wraps the driver error; the SQLSTATE sits on the cause chain.
    for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
      const code = (e as { code?: unknown }).code;
      if (typeof code === "string") return code;
    }
  }
  return undefined;
}

/** Slice 0–5 shaped data written with the pre-currency columns only. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'FINANCE') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', 'approver@test.local') RETURNING id`;
  const doc = (
    status: string,
    currency: string | null,
    invoiceNo: string,
    reason: string | null = null,
  ) => sql`
    INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by, file_name,
      supplier_tax_id, invoice_no, invoice_no_normalized, invoice_date, currency,
      net_minor, vat_minor, gross_minor)
    VALUES (${status}, ${reason}, ${dept?.id}, ${user?.id}, 'legacy.pdf', '1234567890',
      ${invoiceNo}, ${invoiceNo}, '2026-11-01', ${currency}, 100000, 20000, 120000)
    RETURNING id`;
  const [posted] = await doc("POSTED", "TRY", "LEG1");
  await doc("QUARANTINED", "USD", "LEG2", "UNSUPPORTED_CONTENT");
  const [env] = await sql`INSERT INTO budget_envelopes (department_id, period, limit_minor)
    VALUES (${dept?.id}, '2026-11', 500000) RETURNING id`;
  await sql`INSERT INTO reservations (document_id, envelope_id, amount_minor, submitted_at,
      released_at, release_reason)
    VALUES (${posted?.id}, ${env?.id}, 100000, now(), now(), 'APPROVED')`;
  const [entry] =
    await sql`INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind)
    VALUES (${env?.id}, ${posted?.id}, 100000, 'POSTING') RETURNING id`;
  await sql`INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind,
      reverses_entry_id, actor_id, reason)
    VALUES (${env?.id}, ${posted?.id}, -100000, 'REVERSAL', ${entry?.id}, ${user?.id}, 'drill')`;
  return { userId: user?.id as string, deptId: dept?.id as string, envId: env?.id as string };
}

async function moneySnapshot() {
  const out: Record<string, unknown> = {};
  for (const t of MONEY_TABLES) {
    const amount = t === "budget_envelopes" ? "limit_minor" : "amount_minor";
    const [row] = await sql.unsafe(
      `SELECT count(*)::int AS n, coalesce(sum(${amount}), 0)::bigint::text AS total FROM ${t}`,
    );
    out[t] = row;
  }
  return out;
}

const currencies = async (table: string) =>
  (await sql.unsafe(`SELECT currency FROM ${table}`)).map((r) => r.currency);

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

describe("ADR-0003 currency expand → backfill → contract", () => {
  it("keeps every legacy row and amount while adding currency = TRY", async () => {
    await migrateTo(LEGACY);
    const { deptId } = await seedLegacy();
    const before = await moneySnapshot();

    await migrateTo(EXPAND);
    // Old application code that does not know the column keeps working.
    await sql`INSERT INTO budget_envelopes (department_id, period, limit_minor)
      VALUES (${deptId}, '2026-12', 0)`;
    for (const t of MONEY_TABLES) expect(await currencies(t)).not.toContain(null);

    await migrateTo(BACKFILL);
    await migrateTo(CONTRACT);

    const after = await moneySnapshot();
    expect(after.reservations).toEqual(before.reservations);
    expect(after.ledger_entries).toEqual(before.ledger_entries);
    expect(after.budget_envelopes).toEqual({ n: 2, total: "500000" });
    for (const t of MONEY_TABLES) expect(new Set(await currencies(t))).toEqual(new Set(["TRY"]));
    const docs = await sql`SELECT status, currency FROM documents ORDER BY invoice_no COLLATE "C"`;
    expect(docs.map((d) => [d.status, d.currency])).toEqual([
      ["POSTED", "TRY"],
      ["QUARANTINED", "USD"],
    ]);
  });

  it("leaves the ledger append-only trigger enabled and enforcing", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(CONTRACT);
    const [trg] = await sql`SELECT tgenabled FROM pg_trigger
      WHERE tgname = 'ledger_entries_append_only'`;
    expect(trg?.tgenabled).toBe("O");
    expect(await pgCode(sql`UPDATE ledger_entries SET reason = 'tamper'`)).toBe("23001");
  });

  it("aborts the backfill instead of mutating a NULL-currency ledger row", async () => {
    await migrateTo(LEGACY);
    const { envId } = await seedLegacy();
    await migrateTo(EXPAND);
    const [doc] = await sql`SELECT id FROM documents WHERE status = 'POSTED'`;
    await sql`INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind, currency)
      VALUES (${envId}, ${doc?.id}, 1, 'POSTING', NULL)`;

    const err = await migrateTo(BACKFILL).catch((e: { cause?: { code?: string } }) => e);
    expect(err?.cause?.code ?? (err as { code?: string })?.code).toBe("23001");
    const [row] = await sql`SELECT count(*)::int AS n FROM ledger_entries WHERE currency IS NULL`;
    expect(row?.n).toBe(1);
  });

  it("contract rejects NULL and non-TRY money rows", async () => {
    await migrateTo(LEGACY);
    const { deptId, envId } = await seedLegacy();
    await migrateTo(CONTRACT);
    const [doc] = await sql`SELECT id FROM documents WHERE status = 'POSTED'`;

    for (const currency of [null, "USD"]) {
      const expected = currency === null ? "23502" : "23514";
      expect(
        await pgCode(sql`INSERT INTO budget_envelopes (department_id, period, limit_minor, currency)
          VALUES (${deptId}, '2027-01', 0, ${currency})`),
      ).toBe(expected);
      expect(
        await pgCode(sql`INSERT INTO reservations (document_id, envelope_id, amount_minor,
            submitted_at, currency)
          VALUES (${doc?.id}, ${envId}, 1, now(), ${currency})`),
      ).toBe(expected);
      expect(
        await pgCode(sql`INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind,
            currency)
          VALUES (${envId}, ${doc?.id}, 1, 'POSTING', ${currency})`),
      ).toBe(expected);
    }
  });

  it("documents: TRY is required only after validation; quarantined USD (AC1.7) still persists", async () => {
    await migrateTo(LEGACY);
    const { userId, deptId } = await seedLegacy();
    await migrateTo(CONTRACT);
    const insertDoc = (status: string, currency: string | null, invoiceNo: string) => sql`
      INSERT INTO documents (status, department_id, uploaded_by, file_name, supplier_tax_id,
        invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor)
      VALUES (${status}, ${deptId}, ${userId}, 'x.pdf', '1234567891', ${invoiceNo}, ${invoiceNo},
        '2026-11-02', ${currency}, 100000, 20000, 120000)`;

    expect(await pgCode(insertDoc("POSTED", "USD", "N1"))).toBe("23514");
    expect(await pgCode(insertDoc("REVERSED", "USD", "N2"))).toBe("23514");
    expect(await pgCode(insertDoc("QUARANTINED", "USD", "N3"))).toBeUndefined();
    expect(await pgCode(insertDoc("DISCARDED", "USDX", "N4"))).toBeUndefined();
    expect(
      await pgCode(sql`INSERT INTO documents (status, quarantine_reason, department_id,
          uploaded_by, file_name)
        VALUES ('QUARANTINED', 'PARSE_FAILED', ${deptId}, ${userId}, 'broken.pdf')`),
    ).toBeUndefined();
  });
});

describe("#9 invoice key backfill (0008)", () => {
  const keyed = async (deptId: string, userId: string, status: string, no: string, key: string) =>
    sql`INSERT INTO documents (status, department_id, uploaded_by, file_name, supplier_tax_id,
        invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor)
      VALUES (${status}, ${deptId}, ${userId}, 'k.pdf', '1234567892', ${no}, ${key}, '2026-11-03',
        'TRY', 100000, 20000, 120000) RETURNING id`;
  const keys = async () =>
    (
      await sql`SELECT invoice_no, invoice_no_normalized AS k FROM documents ORDER BY invoice_no COLLATE "C"`
    ).map((r) => [r.invoice_no, r.k]);

  it('rewrites legacy toUpperCase keys to the COLLATE "C" key and keeps PARSE_FAILED NULL', async () => {
    await migrateTo(CONTRACT);
    const { userId, deptId } = await seedLegacy();
    await keyed(deptId, userId, "EXTRACTED", "İnv-1", "İNV1");
    await keyed(deptId, userId, "DISCARDED", "straße", "STRASSE");
    await sql`INSERT INTO documents (status, quarantine_reason, department_id, uploaded_by, file_name)
      VALUES ('QUARANTINED', 'PARSE_FAILED', ${deptId}, ${userId}, 'broken.pdf')`;
    await migrateTo(INVOICE_KEY);
    expect(await keys()).toEqual([
      ["LEG1", "LEG1"],
      ["LEG2", "LEG2"],
      ["straße", "STRAßE"],
      ["İnv-1", "INV1"],
      [null, null],
    ]);
  });

  it("aborts atomically (23505) when the new key collides between two live documents", async () => {
    await migrateTo(CONTRACT);
    const { userId, deptId } = await seedLegacy();
    await keyed(deptId, userId, "POSTED", "INV-2", "INV2");
    await keyed(deptId, userId, "EXTRACTED", "İnv-2", "İNV2");
    const before = await keys();
    expect(await pgCode(migrateTo(INVOICE_KEY))).toBe("23505");
    expect(await keys()).toEqual(before);
  });
});

describe("Slice 9 document file columns (0010)", () => {
  it("keeps every legacy document and leaves its four file columns NULL", async () => {
    await migrateTo(ACCOUNTS);
    await seedLegacy();
    const before = await sql`SELECT id, status FROM documents ORDER BY id`;
    await migrateTo(DOCUMENT_FILE);
    const after = await sql`SELECT id, status, file_sha256, file_mime, file_size_bytes,
      file_storage_key FROM documents ORDER BY id`;
    expect(after.map((r) => [r.id, r.status])).toEqual(before.map((r) => [r.id, r.status]));
    for (const r of after) {
      expect([r.file_sha256, r.file_mime, r.file_size_bytes, r.file_storage_key]).toEqual([
        null,
        null,
        null,
        null,
      ]);
    }
  });
});

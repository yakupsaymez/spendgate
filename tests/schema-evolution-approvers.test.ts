import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl } from "../src/db/client";

// ADR-0003 §5 / ADR-0011 §8: Slice 18's expand → backfill → contract, each phase on its own.
const LEGACY = "0022_documents_ettn_contract";
const EXPAND = "0023_approvers_expand";
const BACKFILL = "0024_approvers_backfill";
const CONTRACT = "0025_approvers_contract";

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

async function pgError(query: Promise<unknown>) {
  try {
    await query;
  } catch (err) {
    for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
      const x = e as { code?: unknown; constraint_name?: string };
      if (typeof x.code === "string") return { code: x.code, constraint: x.constraint_name };
    }
  }
  return undefined;
}

const DEPT_EMAIL = "dept-now@test.local";
let ids = { dept: "", user: "", env: "" };

/** One RESERVED document with its reservation and token; `recipient` shapes its outbox row. */
async function reservedLegacy(n: number, recipient: string | null) {
  const [doc] = await sql`
    INSERT INTO documents (status, department_id, uploaded_by, file_name, supplier_tax_id,
      invoice_no, invoice_no_normalized, invoice_date, currency, net_minor, vat_minor, gross_minor,
      document_discount_minor, withheld_vat_minor, payable_minor, source)
    VALUES ('RESERVED', ${ids.dept}, ${ids.user}, ${`legacy-${n}.pdf`}, '1234567890',
      ${`LEG${n}`}, ${`LEG${n}`}, '2026-11-01', 'TRY', 1000, 0, 1000, 0, 0, 1000, 'LLM')
    RETURNING id`;
  const [res] = await sql`
    INSERT INTO reservations (document_id, envelope_id, amount_minor, submitted_at)
    VALUES (${doc?.id}, ${ids.env}, 1000, now()) RETURNING id`;
  const [tok] = await sql`
    INSERT INTO approval_tokens (token_hash, reservation_id, expires_at)
    VALUES (${`hash-${n}`}, ${res?.id}, now() + interval '72 hours') RETURNING id`;
  if (recipient !== null) {
    await sql`INSERT INTO outbox_messages (kind, document_id, approval_token_id, recipient, body)
      VALUES ('APPROVAL_LINK', ${doc?.id}, ${tok?.id}, ${recipient}, 'Onay bekleyen fatura')`;
  }
  return { reservation: res?.id as string, token: tok?.id as string };
}

/** Pre-Slice 18: three tokens — outbox recipient, empty recipient (budget-store `?? ""`), no outbox. */
async function seedLegacy() {
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES ('legacy@test.local', 'x', 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('Legacy', ${DEPT_EMAIL}) RETURNING id`;
  const [env] = await sql`INSERT INTO budget_envelopes (department_id, period, limit_minor)
    VALUES (${dept?.id}, '2026-11', 100000) RETURNING id`;
  ids = { user: user?.id as string, dept: dept?.id as string, env: env?.id as string };
  return {
    sent: await reservedLegacy(1, "sent-to@test.local"),
    empty: await reservedLegacy(2, ""),
    none: await reservedLegacy(3, null),
  };
}

const tokens = () =>
  sql`SELECT id, approver_role, approver_email FROM approval_tokens ORDER BY token_hash`;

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

describe("ADR-0011 §8 approvers expand → backfill → contract (0023–0025)", () => {
  it("expand adds nullable columns, the PRIMARY default and the audit value; old rows keep working", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(EXPAND);
    const rows = await tokens();
    expect(rows.map((r) => [r.approver_role, r.approver_email])).toEqual([
      ["PRIMARY", null],
      ["PRIMARY", null],
      ["PRIMARY", null],
    ]);
    const [dept] = await sql`SELECT backup_approver_email FROM departments`;
    expect(dept?.backup_approver_email).toBeNull();
    // Old code (no role, no email) can still insert; the reservation is still one-token here.
    expect(
      await pgError(sql`INSERT INTO approval_tokens (token_hash, reservation_id, expires_at)
        SELECT 'hash-x', reservation_id, expires_at FROM approval_tokens LIMIT 1`),
    ).toMatchObject({ code: "23505" });
    const [value] = await sql`SELECT 'APPROVAL_RESENT'::audit_event AS v`;
    expect(value?.v).toBe("APPROVAL_RESENT");
  });

  it("backfill: outbox recipient, else (empty or none) the department's address; idempotent", async () => {
    await migrateTo(LEGACY);
    await seedLegacy();
    await migrateTo(BACKFILL);
    const rows = await tokens();
    expect(rows.map((r) => [r.approver_role, r.approver_email])).toEqual([
      ["PRIMARY", "sent-to@test.local"],
      ["PRIMARY", DEPT_EMAIL],
      ["PRIMARY", DEPT_EMAIL],
    ]);
    for (const stmt of readFileSync(`drizzle/${BACKFILL}.sql`, "utf8").split(
      "--> statement-breakpoint",
    )) {
      await sql.unsafe(stmt);
    }
    expect(await tokens()).toEqual(rows);
  });

  it("contract keeps legacy rows and enforces role, email, one usable token per role and a distinct backup", async () => {
    await migrateTo(LEGACY);
    const legacy = await seedLegacy();
    await migrateTo(CONTRACT);
    expect(await tokens()).toHaveLength(3);
    expect(await sql`SELECT count(*)::int AS n FROM outbox_messages`).toEqual([{ n: 2 }]);

    const { reservation } = legacy.sent;
    const insert = (hash: string, role: string | null, email: string | null) =>
      sql`INSERT INTO approval_tokens (token_hash, reservation_id, expires_at, approver_role,
        approver_email) VALUES (${hash}, ${reservation}, now(), ${role}, ${email})`;

    expect(await pgError(insert("h1", "PRIMARY", "x@test.local"))).toMatchObject({
      code: "23505",
      constraint: "approval_tokens_usable_role_idx",
    });
    await insert("h2", "BACKUP", "b@test.local");
    expect(await pgError(insert("h3", "OTHER", "o@test.local"))).toMatchObject({
      code: "23514",
      constraint: "approval_tokens_role_known",
    });
    expect(await pgError(insert("h4", "BACKUP", null))).toMatchObject({ code: "23502" });
    // A used-up token frees its role for a renewal (ADR-0011 §4).
    await sql`UPDATE approval_tokens SET consumed_at = now() WHERE id = ${legacy.sent.token}`;
    await insert("h5", "PRIMARY", "x@test.local");

    expect(
      await pgError(
        sql`UPDATE departments SET backup_approver_email = upper(approver_email) WHERE id = ${ids.dept}`,
      ),
    ).toMatchObject({ code: "23514", constraint: "departments_backup_differs" });
    await sql`UPDATE departments SET backup_approver_email = 'other@test.local' WHERE id = ${ids.dept}`;
  });
});

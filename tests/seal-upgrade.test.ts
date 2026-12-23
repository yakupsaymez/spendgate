import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  approveOldLink,
  BEFORE_EXPIRY,
  carried,
  compareCarried,
  expireAndResubmit,
} from "../scripts/seal/v3-data";
import type { BackupManifest } from "../src/contracts/backup-manifest";
import { collectManifest } from "../src/db/backup-manifest";
import { databaseUrl } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { hashPassword } from "../src/server/password";

// Slice 24 (AC24.1, AC24.2): the functions the seal drill runs on the archived backup, here on
// synthetic rows written into the v2.0.0 schema (0017) before v3's migrations are applied.

const V2_LAST = "0017_outbox_delivery_contract";
const OPERATOR = { email: "v2-operator@test.local", password: "v2-operator-pass" };
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const TOKENS = { reserved: "R".repeat(43), expired: "E".repeat(43) };

const target = new URL(databaseUrl());
target.pathname = "/spendgate_migration_test";
const url = target.toString();
const admin = new URL(databaseUrl());
admin.pathname = "/postgres";

const scratch = mkdtempSync(join(tmpdir(), "spendgate-seal-upgrade-"));
const storage = join(scratch, "depo");
let passwordHash = "";
let before: BackupManifest;

/** The first 18 migrations, as v2.0.0 shipped them. */
function v2Migrations(): string {
  const dir = join(scratch, "v2");
  mkdirSync(dir);
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  const last = journal.entries.findIndex((e: { tag: string }) => e.tag === V2_LAST);
  const entries = journal.entries.slice(0, last + 1);
  expect(entries).toHaveLength(18);
  for (const { tag } of entries) cpSync(`drizzle/${tag}.sql`, join(dir, `${tag}.sql`));
  mkdirSync(join(dir, "meta"));
  writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}
let v2Dir = "";

async function v2Document(sql: postgres.Sql, ids: Record<string, string>, d: V2Document) {
  const digest = sha(d.no);
  const [doc] = await sql`INSERT INTO documents (status, department_id, uploaded_by, file_name,
      supplier_tax_id, invoice_no, invoice_no_normalized, invoice_date, currency, net_minor,
      vat_minor, gross_minor, document_discount_minor, withheld_vat_minor, payable_minor,
      file_sha256, file_mime, file_size_bytes, file_storage_key)
    VALUES (${d.status}, ${ids.dept as string}, ${ids.user as string}, ${`${d.no}.pdf`},
      '1234567890', ${d.no}, ${d.no}, ${`${d.period}-15`}, 'TRY', ${d.minor}, 0, ${d.minor}, 0, 0,
      ${d.minor}, ${digest}, 'application/pdf', ${d.no.length}, ${`${digest.slice(0, 2)}/${digest}`})
    RETURNING id`;
  const [envelope] = await sql`INSERT INTO budget_envelopes (department_id, period, limit_minor)
    VALUES (${ids.dept as string}, ${d.period}, 1000000) RETURNING id`;
  const id = doc?.id as string;
  await sql`INSERT INTO document_lines (document_id, position, description, quantity_milli,
      unit_price_minor, discount_minor, vat_rate, net_minor_read, vat_minor_read, net_minor,
      vat_minor, withholding_tenths)
    VALUES (${id}, 0, 'Item', 1000, ${d.minor}, 0, 0, ${d.minor}, 0, ${d.minor}, 0, 0)`;
  await sql`INSERT INTO audit_events (document_id, event, before, after)
    VALUES (${id}, 'EXTRACTED', '{}', '{}')`;
  if (d.status === "POSTED") {
    await sql`INSERT INTO ledger_entries (envelope_id, document_id, amount_minor, kind)
      VALUES (${envelope?.id}, ${id}, ${d.minor}, 'POSTING')`;
    return;
  }
  const expired = d.status === "EXPIRED";
  const [reservation] = await sql`INSERT INTO reservations (document_id, envelope_id, amount_minor,
      submitted_at, released_at, release_reason)
    VALUES (${id}, ${envelope?.id}, ${d.minor}, '2026-12-08T02:49:23+03',
      ${expired ? d.expiresAt : null}, ${expired ? "EXPIRED" : null}) RETURNING id`;
  const [token] = await sql`INSERT INTO approval_tokens (token_hash, reservation_id, expires_at)
    VALUES (${sha(d.token)}, ${reservation?.id}, ${d.expiresAt}) RETURNING id`;
  await sql`INSERT INTO outbox_messages (kind, document_id, recipient, body, approval_token_id,
      next_attempt_at)
    VALUES ('APPROVAL_LINK', ${id}, 'approver@test.local',
      ${`Onay bekleyen fatura ${d.no}: /approve/${d.token}`}, ${token?.id}, now())`;
}
type V2Document = {
  no: string;
  status: "POSTED" | "RESERVED" | "EXPIRED";
  period: string;
  minor: number;
  token: string;
  expiresAt: string;
};

const DOCUMENTS: V2Document[] = [
  { no: "V2A", status: "POSTED", period: "2029-01", minor: 250_000, token: "", expiresAt: "" },
  {
    ...{ no: "V2B", status: "RESERVED", period: "2029-02", minor: 40_000 },
    ...{ token: TOKENS.reserved, expiresAt: "2026-12-11T02:49:23+03" },
  },
  {
    ...{ no: "V2C", status: "EXPIRED", period: "2029-03", minor: 80_000 },
    ...{ token: TOKENS.expired, expiresAt: "2020-01-04T12:00:00+03" },
  },
];

beforeAll(async () => {
  v2Dir = v2Migrations();
  passwordHash = await hashPassword(OPERATOR.password);
  mkdirSync(storage);
});
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

beforeEach(async () => {
  const root = postgres(admin.toString(), { onnotice: () => {} });
  await root.unsafe(`DROP DATABASE IF EXISTS "spendgate_migration_test" WITH (FORCE)`);
  await root.unsafe(`CREATE DATABASE "spendgate_migration_test"`);
  await root.end();
  const sql = postgres(url, { onnotice: () => {} });
  await migrate(drizzle(sql), { migrationsFolder: v2Dir });
  const [user] = await sql`INSERT INTO users (email, password_hash, role)
    VALUES (${OPERATOR.email}, ${passwordHash}, 'OPERATOR') RETURNING id`;
  const [dept] = await sql`INSERT INTO departments (name, approver_email)
    VALUES ('V2', 'approver@test.local') RETURNING id`;
  for (const d of DOCUMENTS) await v2Document(sql, { user: user?.id, dept: dept?.id }, d);
  // The v2 manifest: v2's own collector does not know file_purged_at, so the counts are read here.
  const [n] = await sql`SELECT (SELECT count(*)::int FROM ledger_entries) AS ledger,
    (SELECT count(*)::int FROM audit_events) AS audit`;
  const envelopes = await sql`SELECT e.id, coalesce(sum(l.amount_minor), 0)::text AS net
    FROM budget_envelopes e LEFT JOIN ledger_entries l ON l.envelope_id = e.id GROUP BY e.id`;
  const blobs = await sql`SELECT file_storage_key AS key, file_sha256 AS sha256 FROM documents
    ORDER BY 1`;
  before = {
    ...{ version: 1, database: "v2", incomplete: [] },
    tables: { "public.ledger_entries": n?.ledger, "public.audit_events": n?.audit },
    envelopes: Object.fromEntries(envelopes.map((e) => [e.id, e.net])),
    blobs: blobs.map((b) => ({ key: b.key, sha256: b.sha256 })),
  };
  await sql.end();
  await runMigrations(url);
});

describe("AC24.1: what an upgrade from v2.0.0 carries over", () => {
  it("nothing differs after v3's migrations", async () => {
    expect(compareCarried(before, await collectManifest(url))).toEqual([]);
  });

  it("names a lost ledger row, a changed envelope sum, a lost file and a row in admin_events", async () => {
    const after = await collectManifest(url);
    const [envelope] = Object.entries(before.envelopes).find(([, net]) => net === "250000") ?? [];
    const [blob] = before.blobs;
    const changed: BackupManifest = {
      ...after,
      tables: {
        ...after.tables,
        ...{ "public.ledger_entries": 0, "public.admin_events": 1, "public.audit_events": 4 },
      },
      envelopes: { ...after.envelopes, [envelope as string]: "249999" },
      blobs: after.blobs.slice(1),
    };
    expect(compareCarried(before, changed)).toEqual([
      { kind: "ROW_COUNT", detail: "public.admin_events: expected 0, got 1" },
      { kind: "ROW_COUNT", detail: "public.audit_events: expected 3, got 4" },
      { kind: "ROW_COUNT", detail: "public.ledger_entries: expected 1, got 0" },
      { kind: "LEDGER", detail: `${envelope}: expected 250000, got 249999` },
      { kind: "BLOB_RECORD", detail: `${blob?.key}: expected ${blob?.sha256}, got none` },
    ]);
  });

  it("the drill's step fails on a changed sum and on a file that is not in the store", async () => {
    const folder = mkdtempSync(join(scratch, "tasinan-"));
    const manifest = (name: string, content: BackupManifest) => {
      writeFileSync(join(folder, name), JSON.stringify(content));
      return join(folder, name);
    };
    for (const { no } of DOCUMENTS) {
      mkdirSync(join(folder, sha(no).slice(0, 2)), { recursive: true });
      writeFileSync(join(folder, sha(no).slice(0, 2), sha(no)), no);
    }
    const good = manifest("iyi.json", before);
    expect((await carried(url, good, folder)).blobs).toBe(3);
    const envelopes = Object.fromEntries(Object.keys(before.envelopes).map((id) => [id, "1"]));
    const changed = carried(url, manifest("degisen.json", { ...before, envelopes }), folder);
    await expect(changed).rejects.toThrow("yükseltme veriyi değiştirdi");
    await expect(carried(url, good, storage)).rejects.toThrow("yükseltme veriyi değiştirdi");
  });
});

describe("AC24.2: v2's documents under v3's code", () => {
  it("before the deadline the old link approves the RESERVED document", async () => {
    const facts = await approveOldLink(url, storage);
    expect(facts).toMatchObject({ documents: 3, source: "LLM", status: "POSTED" });
    expect(facts.addedMinor).toBe(40_000);
  });

  it("with the real clock the link is gone and the EXPIRED document is submitted again", async () => {
    expect(BEFORE_EXPIRY.getTime()).toBeLessThan(Date.now());
    const facts = await expireAndResubmit(url, storage, OPERATOR);
    expect(facts).toMatchObject({ view: 410, status: "EXPIRED", resubmitted: "RESERVED" });
  });

  it("an approval after the deadline is not accepted as proof", async () => {
    await expect(approveOldLink(url, storage, new Date())).rejects.toThrow(/410/);
  });
});

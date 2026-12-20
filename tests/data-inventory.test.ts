import { readFileSync } from "node:fs";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema";

// AC20.3 / ADR-0013: docs/DATA.md lists every column that can carry personal data or a secret.
// Every text and jsonb column of the schema is either named there as `table.column` or classified
// here as not personal, so a new column cannot slip past the inventory unclassified.
const DATA = readFileSync("docs/DATA.md", "utf8");

const NOT_PERSONAL = new Set([
  "budget_envelopes.period",
  "budget_envelopes.currency",
  "reservations.currency",
  "approval_tokens.approver_role",
  "ledger_entries.currency",
  "departments.name",
  "documents.invoice_no",
  "documents.invoice_no_normalized",
  "documents.currency",
  "documents.file_sha256",
  "documents.file_mime",
  "documents.file_storage_key",
  "documents.source",
  "documents.einvoice_profile",
  "documents.einvoice_type",
  "documents.signature_trust",
]);

function textColumns(): string[] {
  const names: string[] = [];
  for (const value of Object.values(schema)) {
    if (!(value instanceof PgTable)) continue;
    const config = getTableConfig(value);
    for (const column of config.columns) {
      if (["PgText", "PgJsonb", "PgVarchar"].includes(column.columnType)) {
        names.push(`${config.name}.${column.name}`);
      }
    }
  }
  return names.sort();
}

describe("docs/DATA.md data inventory (AC20.3)", () => {
  it("names every text and jsonb column that is not classified as not personal", () => {
    const columns = textColumns();
    expect(columns.length).toBeGreaterThan(20);
    const missing = columns.filter((c) => !NOT_PERSONAL.has(c) && !DATA.includes(`\`${c}\``));
    expect(missing).toEqual([]);
    // The exemptions are real columns, not stale names.
    expect([...NOT_PERSONAL].filter((c) => !columns.includes(c))).toEqual([]);
  });

  it("lists the indefinite append-only tables, the outbound flows and the open legal questions", () => {
    for (const table of ["audit_events", "admin_events", "outbox_messages", "ledger_entries"]) {
      expect(DATA).toContain(`\`${table}\``);
    }
    for (const flow of ["LLM sağlayıcısı", "SMTP", "Defter CSV'si", "Yedek", "Nabız ucu"]) {
      expect(DATA).toContain(flow);
    }
    expect(DATA).toContain("hukukçuya sorulacak");
    expect(DATA).toContain("Yurt dışına veri aktarımı");
    expect(DATA).toContain("Hukuki uygunluk iddia etmez");
  });

  it("ties file removal to the jobs being run, never to a fixed promise", () => {
    expect(DATA).toContain("saklama işi çalıştırıldığında");
    expect(DATA).toContain("temizlik işi çalıştırıldığında");
    expect(DATA).not.toMatch(/\d+ günde silinir/);
  });
});

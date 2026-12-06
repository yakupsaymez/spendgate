import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizeInvoiceNo } from "../src/contracts/documents";
import { databaseUrl } from "../src/db/client";

/** #9: the SQL twin of `normalizeInvoiceNo`, exactly as written in drizzle/0008. */
const KEY_SQL = `upper(translate(regexp_replace("invoice_no" COLLATE "C", '[\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff-]+', '', 'g'), 'ıİ', 'iI') COLLATE "C")`;

const INPUTS = [
  "abc-2026 000000001",
  "fatura-ı1",
  "FATURA-I1",
  "İNV 1",
  "inv-i",
  "INV-I",
  "ıiİI",
  "é-1",
  "straße",
  "a\u00a0b",
  "a\u2003b",
  "INV\u202f1",
  "a\u3000b\ufeffc",
  "x\t-\n\r\v\fy",
];

let sql: postgres.Sql;

beforeAll(() => {
  sql = postgres(databaseUrl(), { onnotice: () => {} });
});

afterAll(async () => {
  await sql.end();
});

const sqlKey = async (raw: string, collation?: string): Promise<string> => {
  const col = collation ? `$1::text COLLATE "${collation}"` : "$1::text";
  const [row] = await sql.unsafe(`SELECT ${KEY_SQL} AS key FROM (SELECT ${col} AS invoice_no) t`, [
    raw,
  ]);
  return row?.key as string;
};

describe('invoice key: domain ≡ PostgreSQL COLLATE "C" (AC6.2, #9)', () => {
  it("folds Turkish i/ı/İ/I to ASCII I and upper-cases only ASCII", () => {
    expect(normalizeInvoiceNo("fatura-ı1")).toBe("FATURAI1");
    expect(normalizeInvoiceNo("İNV 1")).toBe("INV1");
    expect(normalizeInvoiceNo("ıiİI")).toBe("IIII");
    expect(normalizeInvoiceNo("é-1")).toBe("é1");
    expect(normalizeInvoiceNo("straße")).toBe("STRAßE");
    expect(normalizeInvoiceNo("a\u00a0b")).toBe("AB");
    expect(normalizeInvoiceNo("a\u2003b")).toBe("AB");
    // Narrow NBSP is common in Turkish number formatting; it must not split a duplicate key (D1).
    expect(normalizeInvoiceNo("INV\u202f1")).toBe("INV1");
  });

  it("produces the byte-identical key in SQL for every input", async () => {
    for (const raw of INPUTS) {
      expect(await sqlKey(raw), JSON.stringify(raw)).toBe(normalizeInvoiceNo(raw));
    }
  });

  it("matches for every BMP code point, not just a sample", async () => {
    // Surrogates cannot be stored as text and NUL is rejected by PostgreSQL.
    const raws: string[] = [];
    for (let c = 1; c < 0x10000; c++) {
      if (c < 0xd800 || c > 0xdfff) raws.push(`a${String.fromCharCode(c)}b`);
    }
    const rows = await sql.unsafe(
      `SELECT ${KEY_SQL} AS key FROM unnest($1::text[]) WITH ORDINALITY AS t(invoice_no, n) ORDER BY n`,
      [raws],
    );
    const mismatches = raws
      .map((raw, i) => [raw, rows[i]?.key, normalizeInvoiceNo(raw)] as const)
      .filter(([, db, ts]) => db !== ts)
      .map(([raw]) => (raw.codePointAt(1) ?? 0).toString(16));
    expect(rows.length).toBe(raws.length);
    expect(mismatches).toEqual([]);
  });

  it("stays identical under a Turkish ICU column collation", async (ctx) => {
    const [icu] = await sql`SELECT 1 FROM pg_collation WHERE collname = 'tr-TR-x-icu'`;
    if (!icu) ctx.skip();
    // A bare upper() under tr-TR maps ASCII i to dotted İ: the reason COLLATE "C" is mandatory.
    const [bare] = await sql.unsafe(`SELECT upper('inv-i' COLLATE "tr-TR-x-icu") AS v`);
    expect(bare?.v).toBe("İNV-İ");
    for (const raw of INPUTS) {
      expect(await sqlKey(raw, "tr-TR-x-icu"), JSON.stringify(raw)).toBe(normalizeInvoiceNo(raw));
    }
  });

  it("drizzle/0008 backfills with exactly this expression", () => {
    const migration = readFileSync("drizzle/0008_invoice_key_collate_c.sql", "utf8");
    expect(migration).toContain(KEY_SQL);
  });
});

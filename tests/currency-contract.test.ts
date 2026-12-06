import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CURRENCY, currencySchema, envelopeInputSchema } from "../src/contracts/budget";
import { setupDocumentsSuite } from "./harness";

const { h } = setupDocumentsSuite();

const MONEY_TABLES = ["budget_envelopes", "reservations", "ledger_entries"] as const;
const CURRENCY_CHECKS = [
  "budget_envelopes_currency_try",
  "reservations_currency_try",
  "ledger_entries_currency_try",
  "documents_passed_currency_try",
] as const;

describe("currency contract ↔ database (AC6.3, #13)", () => {
  it("the shared Zod contract accepts only the database currency", () => {
    expect(currencySchema.safeParse(CURRENCY).success).toBe(true);
    expect(currencySchema.safeParse("USD").success).toBe(false);
    const parsed = envelopeInputSchema.parse({
      departmentId: "00000000-0000-4000-8000-000000000000",
      period: "2026-12",
      limitMinor: 0,
    });
    expect(parsed.currency).toBe(CURRENCY);
  });

  it("every money table column is NOT NULL with the contract currency as default", async () => {
    const rows = await h.conn.db.execute<{
      table_name: string;
      is_nullable: string;
      column_default: string;
    }>(sql`SELECT table_name, is_nullable, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'currency'
        AND table_name IN ('budget_envelopes', 'reservations', 'ledger_entries')
      ORDER BY table_name`);
    expect(rows.map((r) => r.table_name)).toEqual([...MONEY_TABLES].sort());
    for (const r of rows) {
      expect(r.is_nullable, r.table_name).toBe("NO");
      expect(r.column_default, r.table_name).toBe(`'${CURRENCY}'::text`);
    }
  });

  it("every currency CHECK pins the contract currency", async () => {
    const rows = await h.conn.db.execute<{ conname: string; def: string }>(
      sql`SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conname IN ${sql.raw(`(${CURRENCY_CHECKS.map((c) => `'${c}'`).join(", ")})`)}
        ORDER BY conname`,
    );
    expect(rows.map((r) => r.conname)).toEqual([...CURRENCY_CHECKS].sort());
    for (const r of rows) expect(r.def, r.conname).toContain(`currency = '${CURRENCY}'::text`);
  });

  it("PUT /envelopes rejects a non-contract currency instead of silently storing TRY", async () => {
    const res = await h.client.envelopes.$put(
      {
        json: {
          departmentId: h.departmentId,
          period: "2031-01",
          limitMinor: 1000,
          currency: "USD" as typeof CURRENCY,
        },
      },
      { headers: { cookie: h.financeCookie } },
    );
    expect(res.status).toBe(400);

    const ok = await h.client.envelopes.$put(
      { json: { departmentId: h.departmentId, period: "2031-01", limitMinor: 1000 } },
      { headers: { cookie: h.financeCookie } },
    );
    expect(ok.status).toBe(200);
  });
});

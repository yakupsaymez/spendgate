import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { documents } from "../src/db/schema";
import { persistExtraction } from "../src/server/document-store";
import { createWorker } from "../src/server/worker";
import { twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";
import { captureOutput, jsonLines, startApiProcess } from "./log-capture";

// AC20.2 / ADR-0013 §8: the three log lines that printed a raw error. Each test feeds an error
// that carries a personal value and shows the logged line names the error but not the value.
const TCKN = "10000000146";
const ADDRESS = "approver@x.test";

const s = setupDocumentsSuite();
const { h } = s;

/** A real PostgreSQL CHECK violation: its `detail` quotes the whole failing row, TCKN included. */
async function checkViolation(documentId: string): Promise<Error> {
  try {
    await h.conn.db
      .update(documents)
      .set({ supplierTaxId: `${TCKN}X` })
      .where(eq(documents.id, documentId));
  } catch (err) {
    return err as Error;
  }
  throw new Error("expected the supplier_tax_id CHECK to refuse the update");
}

/** Proxies `db`; the first `transaction` call throws `err`, everything else is untouched. */
function failingFirstTransaction(db: Db, err: Error): Db {
  let thrown = false;
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "transaction" && !thrown) {
        thrown = true;
        return async () => {
          throw err;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("error log lines carry no personal value (AC20.2)", () => {
  it("document-store: a rejected persist logs the error class and code, not the failing row", async () => {
    const existing = await s.uploadOk(output(twoLineInvoice(5_000)));
    const err = await checkViolation(existing.id);
    // Precondition: the error really carries the value.
    expect(`${err.message} ${(err as { detail?: string }).detail}`).toContain(TCKN);

    const base = {
      departmentId: h.departmentId,
      uploadedBy: h.operatorId,
      fileName: "persist-rejected.pdf",
      source: "LLM" as const,
    };
    const raw = { ...twoLineInvoice(5_000), supplierTaxId: TCKN };
    const { result, text } = await captureOutput(() =>
      persistExtraction(failingFirstTransaction(h.conn.db, err), base, { ok: true, raw }),
    );
    expect(result.ok).toBe(true);
    expect(jsonLines(text)).toContainEqual(
      expect.objectContaining({
        level: "error",
        msg: "extraction persist rejected; quarantining as PARSE_FAILED",
        err: expect.stringContaining("PostgresError code=23514"),
      }),
    );
    expect(text).not.toContain(TCKN);
  });

  it("worker: a step error quoting an address logs the step and the error class only", async () => {
    const err = new Error(`550 5.1.1 <${ADDRESS}>: Recipient address rejected`);
    const broken = new Proxy(h.conn.db, {
      get: () => () => {
        throw err;
      },
    });
    const worker = createWorker({
      db: broken,
      sender: { send: async () => ({ ok: true }) },
      appOrigin: "http://spendgate.test",
    });
    const { result, text } = await captureOutput(() => worker.tick());
    expect(result?.errors.length).toBeGreaterThan(0);
    expect(jsonLines(text)).toContainEqual(
      expect.objectContaining({ msg: "worker step failed", step: "expire", err: "Error" }),
    );
    expect(text).not.toContain(ADDRESS);
    // Not a bare "550": the line's own `time` may end in .550 (#170).
    expect(text).not.toContain("550 5.1.1");
  });

  it("index: a startup error whose message quotes a value logs only the error class and code", async () => {
    // The database name carries the value; PostgreSQL quotes it back in "does not exist".
    const probe = `spendgate_${TCKN}_probe_test`;
    const url = (
      process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test"
    ).replace(/\/[^/]+$/, `/${probe}`);
    const [exists] = await h.conn.db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM pg_database WHERE datname = ${probe}`,
    );
    expect(exists?.n).toBe(0);
    const api = startApiProcess({
      NODE_ENV: "development",
      DATABASE_URL: url,
      PORT: "0",
      LLM_ADAPTER: "fake",
      WORKER_ENABLED: "false",
    });
    expect(await api.exited).toBe(1);
    const text = api.output();
    expect(jsonLines(text)).toContainEqual(
      expect.objectContaining({ msg: "migration gate failed", err: "PostgresError code=3D000" }),
    );
    expect(text).not.toContain(TCKN);
  }, 30_000);
});

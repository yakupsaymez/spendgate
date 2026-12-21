import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { seed } from "../src/db/seed";
import { assertTestDatabaseName, truncateTestTables } from "./db-guard";
import { startRejectingSmtp } from "./fake-smtp";
import { TEST_ROOT_FILE } from "./fixtures/einvoice/signing/sign";
import { type ApiProcess, startApiProcess, waitFor } from "./log-capture";

// Plan answer 9 (C7 part 4): scripts/load-xml.mjs is the live check's write load during a
// backup. Against a real API process on spendgate_test: every upload gets its own ETTN and
// invoice number and reaches RESERVED through the session routes; submits stay under 30 a
// minute (#110). The FINANCE password arrives in LOAD_PASSWORD and is never printed.

const DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
const FINANCE = { email: "finance.load@test.local", password: "finance-load-pass-123" };
const OPERATOR = { email: "operator.load@test.local", password: "operator-load-pass-123" };
const SCRIPT = resolve("scripts/load-xml.mjs");

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => done(port));
    });
  });

let api: ApiProcess;
let base = "";
let storage = "";
const conn = createDb(DB_URL);
let smtp: Awaited<ReturnType<typeof startRejectingSmtp>>;

beforeAll(async () => {
  assertTestDatabaseName(DB_URL);
  await runMigrations();
  await truncateTestTables(conn.db, ["sessions", "users", "departments", "documents"]);
  await seed(conn.db, { operator: OPERATOR, finance: FINANCE });
  storage = mkdtempSync(join(tmpdir(), "spendgate-load-"));
  smtp = await startRejectingSmtp();
  const port = await freePort();
  base = `http://localhost:${port}`;
  api = startApiProcess({
    NODE_ENV: "development",
    DATABASE_URL: DB_URL,
    PORT: String(port),
    FILE_STORAGE_DIR: storage,
    LLM_ADAPTER: "fake",
    APP_ORIGIN: base,
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.port),
    WORKER_ENABLED: "false",
    COMPANY_TAX_ID: "1234567890",
    // ADR-0016 §9: the script signs with the test root, as the livecheck stack trusts it.
    SIGNATURE_TEST_ROOT_FILE: TEST_ROOT_FILE,
    TRUST_PROXY: "false",
  });
  await waitFor(() => api.output().includes('"msg":"SpendGate API listening"'), "the API", api);
}, 60_000);

afterAll(async () => {
  await api?.stop();
  await smtp?.close();
  await conn.close();
  rmSync(storage, { recursive: true, force: true });
});

function load(args: string[], password = FINANCE.password) {
  return new Promise<{ code: number | null; output: string; ms: number }>((done) => {
    const started = Date.now();
    const child = spawn(
      process.execPath,
      [SCRIPT, "--origin", base, "--email", FINANCE.email, ...args],
      { env: { PATH: process.env.PATH ?? "", LOAD_PASSWORD: password } },
    );
    let output = "";
    child.stdout.on("data", (d) => {
      output += d;
    });
    child.stderr.on("data", (d) => {
      output += d;
    });
    child.on("close", (code) => done({ code, output, ms: Date.now() - started }));
  });
}

async function rows() {
  return (await conn.db.execute(sql`
    SELECT status, ettn, invoice_no FROM documents WHERE source = 'EINVOICE_XML'
  `)) as unknown as { status: string; ettn: string; invoice_no: string }[];
}

const count = async (table: string) =>
  Number(
    (
      (await conn.db.execute(sql.raw(`SELECT count(*)::int AS n FROM ${table}`))) as unknown as {
        n: number;
      }[]
    )[0]?.n,
  );

describe("scripts/load-xml.mjs (plan answer 9, #110)", () => {
  it("refuses 30 or more submits a minute before any request", async () => {
    const departments = await count("departments");
    const sessions = await count("sessions");
    const res = await load(["--count", "1", "--per-minute", "30"]);
    expect(res.code).toBe(2);
    expect(res.output).toContain("--per-minute");
    expect(await count("departments")).toBe(departments);
    expect(await count("sessions")).toBe(sessions);
  });

  it("uploads and submits unique e-Fatura XMLs at the given pace; a second run adds more", async () => {
    const first = await load(["--count", "3", "--per-minute", "29"]);
    expect(first.code, first.output).toBe(0);
    // Three submits, two gaps of 60/29 s.
    expect(first.ms).toBeGreaterThanOrEqual(2 * Math.floor(60_000 / 29));
    const second = await load(["--count", "1", "--per-minute", "29"]);
    expect(second.code, second.output).toBe(0);
    const docs = await rows();
    expect(docs).toHaveLength(4);
    expect(docs.every((d) => d.status === "RESERVED")).toBe(true);
    expect(new Set(docs.map((d) => d.ettn)).size).toBe(4);
    expect(new Set(docs.map((d) => d.invoice_no)).size).toBe(4);
    for (const out of [first.output, second.output]) {
      expect(out).not.toContain(FINANCE.password);
    }
    expect(first.output).toContain("load: 3/3 RESERVED");
  }, 60_000);

  it("names a missing LOAD_PASSWORD and stops", async () => {
    const res = await load(["--count", "1"], "");
    expect(res.code).toBe(2);
    expect(res.output).toContain("LOAD_PASSWORD");
  });
});

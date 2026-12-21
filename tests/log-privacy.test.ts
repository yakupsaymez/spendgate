import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { departments, outboxMessages } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { assertTestDatabaseName, truncateTestTables } from "./db-guard";
import { startRejectingSmtp } from "./fake-smtp";
import { signInPlace, TEST_ROOT_FILE } from "./fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic";
import { type ApiProcess, jsonLines, startApiProcess, waitFor } from "./log-capture";

// AC20.2 / ADR-0013 §8: the whole flow (failed logins up to the rate limit, upload, quarantine,
// discard, submit, a refused delivery, approve, reverse) runs against the real API process; its
// stdout and stderr must not contain the TCKN, any e-mail address or the raw token.
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
const TCKN = "10000000146";
const OPERATOR = { email: "operator.log@test.local", password: "operator-pass-123" };
const FINANCE = { email: "finance.log@test.local", password: "finance-pass-123" };
const APPROVER = "approver@spendgate.local"; // seed department "Operations"
// ADR-0016 §9: signed with the test root, which the API below is started with.
const plain = readFileSync(join(EINVOICE_FIXTURES, "temel-satis-tckn.xml"), "utf8");
const xml = signInPlace(plain);
const twin = signInPlace(
  plain.replace("<cbc:ID>SGF2026000000108</cbc:ID>", "<cbc:ID>SGF2026000000109</cbc:ID>"),
);
// ADR-0016 §8 (R2): the signer columns never reach a log line.
const SIGNER = ["SpendGate Test Tedarikçi", "9000000001", "2FBF13756EB36099"];

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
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
  storage = mkdtempSync(join(tmpdir(), "spendgate-logs-"));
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
    WORKER_ENABLED: "true",
    WORKER_INTERVAL_MS: "200",
    COMPANY_TAX_ID: "1234567890",
    TRUST_PROXY: "false",
    SIGNATURE_TEST_ROOT_FILE: TEST_ROOT_FILE,
  });
  await waitFor(() => api.output().includes('"msg":"SpendGate API listening"'), "the API", api);
}, 60_000);

afterAll(async () => {
  await api?.stop();
  await smtp?.close();
  await conn.close();
  rmSync(storage, { recursive: true, force: true });
});

const call = (path: string, init: RequestInit & { cookie?: string } = {}) =>
  fetch(`${base}${path}`, {
    ...init,
    headers: {
      origin: base,
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}),
    },
  });

async function login(creds: { email: string; password: string }): Promise<string> {
  const res = await call("/auth/login", { method: "POST", body: JSON.stringify(creds) });
  expect(res.status).toBe(200);
  return (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
}

async function upload(cookie: string, departmentId: string, text: string, name: string) {
  const form = new FormData();
  form.set("departmentId", departmentId);
  form.set("file", new File([text], name, { type: "application/xml" }));
  const res = await fetch(`${base}/documents`, {
    method: "POST",
    body: form,
    headers: { origin: base, cookie },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; status: string; quarantineReason: string | null };
}

describe("no personal value or secret in the API and worker logs (AC20.2)", () => {
  it("runs the whole flow and finds none of the seeded values in stdout or stderr", async () => {
    // Login and rate-limit path: five refusals then 429, all for the approver's address.
    const wrong = { email: APPROVER, password: "not-the-password-1" };
    const statuses: number[] = [];
    const attempt = () => call("/auth/login", { method: "POST", body: JSON.stringify(wrong) });
    for (let i = 0; i < 6; i++) statuses.push((await attempt()).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);

    const operator = await login(OPERATOR);
    const finance = await login(FINANCE);
    const operations = eq(departments.name, "Operations");
    const [dept] = await conn.db.select().from(departments).where(operations);
    if (!dept) throw new Error("seed department missing");
    const envelope = { departmentId: dept.id, period: "2026-11", limitMinor: 10_000_000 };
    const put = await call("/envelopes", {
      method: "PUT",
      cookie: finance,
      body: JSON.stringify(envelope),
    });
    expect(put.status).toBe(200);

    const doc = await upload(operator, dept.id, xml, "tckn.xml");
    expect(doc.status).toBe("EXTRACTED");
    const dup = await upload(operator, dept.id, twin, "tckn-twin.xml");
    expect(dup.quarantineReason).toBe("DUPLICATE_CONFLICT");
    const post = (path: string, cookie?: string) => call(path, { method: "POST", cookie });
    expect((await post(`/documents/${dup.id}/discard`, operator)).status).toBe(200);

    const submitted = await post(`/documents/${doc.id}/submit`, operator);
    expect(submitted.status).toBe(200);
    const { approvalLink } = (await submitted.json()) as { approvalLink: string };
    const token = approvalLink.split("/").pop();
    if (!token) throw new Error("no approval link");

    // The worker leases the message and the fake relay refuses the recipient with a 550.
    await waitFor(
      async () => {
        const [m] = await conn.db.select().from(outboxMessages);
        return (m?.lastError ?? "").includes("550");
      },
      "a refused delivery",
      api,
    );
    const [message] = await conn.db.select().from(outboxMessages);
    expect(message?.lastError).toContain(APPROVER);
    await waitFor(() => api.output().includes('"failed":1'), "the worker's outbox report", api);

    expect((await post(`/approvals/${token}/approve`)).status).toBe(200);
    const reversed = await call(`/documents/${doc.id}/reverse`, {
      method: "POST",
      cookie: finance,
      body: JSON.stringify({ reason: "AC20.2 log scan" }),
    });
    expect(reversed.status).toBe(200);
    await api.stop();

    const logs = api.output();
    // ADR-0014: every line is JSON (throws on the first that is not).
    const lines = jsonLines(logs);
    // Positive control: the capture really holds the process output, request log included.
    expect(lines).toContainEqual(expect.objectContaining({ msg: "SpendGate API listening" }));
    expect(lines).toContainEqual(expect.objectContaining({ msg: "outbox", sent: 0, failed: 1 }));
    const requests = lines.filter((l) => l.msg === "request");
    expect(requests.length).toBeGreaterThanOrEqual(15);
    expect(requests).toContainEqual(
      expect.objectContaining({ path: "/approvals/:token/approve", status: 200 }),
    );
    expect(requests).toContainEqual(expect.objectContaining({ path: "/auth/login", status: 429 }));
    const seeded = [TCKN, OPERATOR.email, FINANCE.email, APPROVER, token, "/approve/", ...SIGNER];
    for (const secret of seeded) {
      expect(logs, secret).not.toContain(secret);
    }
  }, 90_000);
});

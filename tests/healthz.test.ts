import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { loadEnv } from "../src/server/env";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { type HealthDetail, healthDetail } from "../src/server/ops";

const appWith = (
  db: ReturnType<typeof createDb>["db"],
  storageRoot: string,
  health?: HealthDetail,
) =>
  createApp(
    db,
    new FakeLLMAdapter(new Map()),
    undefined,
    createBlobStore(storageRoot),
    { appOrigin: "http://spendgate.test" },
    {},
    health,
  );
/** AC22.8, ADR-0015 §6: what an installation without the C6 wiring reports. */
const NO_DETAIL = {
  heartbeat: "none",
  alerts: "disabled",
  signature: "production",
  offsite: "unknown",
};

describe("GET /healthz (AC12.1): database + file store", () => {
  const conn = createDb();
  const unreachable = createDb("postgres://localhost:1/unreachable_test");
  let root = "";

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "spendgate-health-"));
  });
  afterAll(async () => {
    chmodSync(root, 0o755);
    rmSync(root, { recursive: true, force: true });
    await conn.close();
    await unreachable.close();
  });

  it("answers 200 without a session when the database and the store are usable", async () => {
    const res = await appWith(conn.db, root).request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: true, storage: true, ...NO_DETAIL });
  });

  it("answers 503 when the store directory is missing", async () => {
    const res = await appWith(conn.db, join(root, "missing")).request("/healthz");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: "unavailable",
      db: true,
      storage: false,
      ...NO_DETAIL,
    });
  });

  it.skipIf(process.getuid?.() === 0)("answers 503 when the store is not readable", async () => {
    chmodSync(root, 0o000);
    try {
      const res = await appWith(conn.db, root).request("/healthz");
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ storage: false });
    } finally {
      chmodSync(root, 0o755);
    }
  });

  it("answers 503 within the probe timeout when the database is unreachable", async () => {
    const started = Date.now();
    const res = await appWith(unreachable.db, root).request("/healthz");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: "unavailable",
      db: false,
      storage: true,
      ...NO_DETAIL,
    });
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});

describe("GET /healthz detail (AC22.8, ADR-0015 §6): fixed values only", () => {
  const conn = createDb();
  const unreachable = createDb("postgres://localhost:1/unreachable_test");
  let root = "";
  let ops = "";
  const HB = "https://hc-ping.com/0b8f6c2e-heartbeat-secret";
  /** What index.ts passes: the production environment, through healthDetail. */
  const production = (over: Record<string, string> = {}) =>
    healthDetail(
      loadEnv({
        NODE_ENV: "production",
        APP_ORIGIN: "https://spendgate.example",
        SMTP_HOST: "smtp",
        DATABASE_URL: "postgres://db:5432/spendgate",
        FILE_STORAGE_DIR: "/app/var/storage",
        ANTHROPIC_API_KEY: "sk-prod",
        ANTHROPIC_MODEL: "claude-opus-5-5",
        COMPANY_TAX_ID: "1234567890",
        ALERT_SMTP_HOST: "smtp.gmail.com",
        ALERT_SMTP_FROM: "SpendGate Ops <alerts@example.com>",
        ALERT_EMAIL_TO: "alerts@example.com",
        HEARTBEAT_URL: HB,
        OPS_STATE_DIR: ops,
        ...over,
      }),
    );
  const body = async (health: HealthDetail, db = conn.db) => {
    const res = await appWith(db, root, health).request("/healthz");
    return { code: res.status, json: (await res.json()) as Record<string, unknown> };
  };
  const writeRun = (run: Record<string, unknown> | string) =>
    writeFileSync(join(ops, "run.json"), typeof run === "string" ? run : JSON.stringify(run));

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "spendgate-health-"));
    ops = mkdtempSync(join(tmpdir(), "spendgate-health-ops-"));
  });
  afterAll(async () => {
    rmSync(root, { recursive: true, force: true });
    rmSync(ops, { recursive: true, force: true });
    await conn.close();
    await unreachable.close();
  });

  it("the production path reports a configured channel and heartbeat, never their values", async () => {
    writeRun({ status: "ok", offsite: "configured", lastSuccessAt: new Date(0).toISOString() });
    const { code, json } = await body(production());
    expect(code).toBe(200);
    expect(json).toMatchObject({ heartbeat: "configured", alerts: "configured" });
    const text = JSON.stringify(json);
    for (const secret of ["hc-ping", "heartbeat-secret", "alerts@example.com", "smtp.gmail", ops]) {
      expect(text).not.toContain(secret);
    }
    const off = await body(production({ ALERT_CHANNEL: "disabled", HEARTBEAT_URL: "" }));
    expect(off.json).toMatchObject({ heartbeat: "none", alerts: "disabled" });
  });

  // ADR-0016 §9, decision 1d: an enabled test root is visible on /healthz, by a fixed value only.
  it("says which roots verify signatures: production, or the pinned test root", async () => {
    expect((await body(production())).json.signature).toBe("production");
    const file = "/app/signature-test-root.pem";
    const test = await body(production({ SIGNATURE_TEST_ROOT_FILE: file }));
    expect(test).toMatchObject({ code: 200, json: { signature: "test-root" } });
    expect(JSON.stringify(test.json)).not.toContain(file);
  });

  it("maps every ops state to one of the four offsite values", async () => {
    const offsite = async () => (await body(production())).json.offsite;
    writeRun({ status: "ok", offsite: "configured" });
    expect(await offsite()).toBe("configured");
    writeRun({ status: "ok", offsite: "disabled" });
    expect(await offsite()).toBe("disabled");
    writeRun({ status: "config_error", offsite: "configured", missing: ["BACKUP_S3_BUCKET"] });
    expect(await offsite()).toBe("invalid");
    writeRun("{half a file");
    expect(await offsite()).toBe("unknown");
    rmSync(join(ops, "run.json"));
    expect(await offsite()).toBe("unknown");
    mkdirSync(join(ops, "run.json"));
    expect(await offsite()).toBe("unknown");
    rmSync(join(ops, "run.json"), { recursive: true });
  });

  it("never changes the status code: 200/503 follow the database and the store only", async () => {
    writeRun({ status: "config_error" });
    const silent = await body(production({ ALERT_CHANNEL: "disabled", HEARTBEAT_URL: "" }));
    expect(silent).toMatchObject({ code: 200, json: { status: "ok", offsite: "invalid" } });
    const down = await body(production(), unreachable.db);
    expect(down).toMatchObject({ code: 503, json: { status: "unavailable", offsite: "invalid" } });
    writeRun({ status: "ok", offsite: "configured" });
    const stillDown = await body(production(), unreachable.db);
    expect(stillDown.code).toBe(503);
  });
});

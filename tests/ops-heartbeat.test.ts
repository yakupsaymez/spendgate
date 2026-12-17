import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { acquireOpsLock } from "../src/db/ops-lock";
import { runOnce } from "../src/db/ops-run";
import type { LogField } from "../src/server/log";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// AC22.7, ADR-0015 §5 (C8b): after a successful run, ops beats once, but only when the monitor's
// last tour (monitor_state/health.json) is healthy and at most 15 minutes old.
const URL_ = process.env.DATABASE_URL as string;
const MIN = 60_000;
const NOW = new Date("2026-12-18T00:00:30Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
type Line = { level: string; msg: string; fields: Record<string, LogField> };

describe("ops heartbeat after a successful run (AC22.7)", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let work = "";
  let n = 0;
  let hits = 0;
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let lines: Line[] = [];
  const log = (
    level: "info" | "warn" | "error",
    msg: string,
    fields: Record<string, LogField> = {},
  ) => void lines.push({ level, msg, fields });

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-ops-beat-"));
    const res = await s.uploadFile(
      asFile(demoPdf("BEAT-1"), "BEAT-1.pdf"),
      output({ ...netInvoice(10_000, "2031-07-15"), invoiceNo: "BEAT-1" }),
    );
    expect(res.status).toBe(201);
    server = createServer((req, res) => {
      hits += 1;
      req.resume();
      res.end("OK");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(work, { recursive: true, force: true });
  });
  beforeEach(() => {
    hits = 0;
    lines = [];
  });
  afterEach(() => {
    // HEARTBEAT_URL is a secret (ADR-0015 §6): never in a log line.
    expect(JSON.stringify(lines)).not.toContain("beat-secret");
  });

  /** A case directory; `health` is written as monitor_state/health.json unless undefined. */
  const setup = (health?: string) => {
    const dir = join(work, `case-${++n}`);
    mkdirSync(join(dir, "monitor"), { recursive: true });
    if (health !== undefined) writeFileSync(join(dir, "monitor", "health.json"), health);
    const env = {
      DATABASE_URL: URL_,
      FILE_STORAGE_DIR: h.blobRoot,
      BACKUP_OUT_DIR: join(dir, "backups"),
      OPS_STATE_DIR: join(dir, "state"),
      MONITOR_STATE_DIR: join(dir, "monitor"),
      BACKUP_LOCK_WAIT_SEC: "0",
      BACKUP_OFFSITE: "disabled",
      HEARTBEAT_URL: `${origin}/ping/beat-secret`,
    };
    return { dir, env };
  };
  const record = (at: string, beat: boolean) => JSON.stringify({ at, beat });
  const decision = () => lines.filter((l) => l.msg === "ops.heartbeat").map((l) => l.fields);

  it("a successful run beats once when the health record is fresh and healthy", async () => {
    const { dir, env } = setup(record(ago(MIN), true));
    const state = await runOnce(env, { now: () => NOW, log });
    expect(state).toMatchObject({ status: "ok" });
    expect(hits).toBe(1);
    expect(decision()).toEqual([{ record: "healthy", sent: true }]);
    expect(readFileSync(join(dir, "state", "run.json"), "utf8")).not.toContain("beat-secret");
  }, 60_000);

  it("a record exactly 15 minutes old is still fresh", async () => {
    const { env } = setup(record(ago(15 * MIN), true));
    await runOnce(env, { now: () => NOW, log });
    expect(hits).toBe(1);
  }, 60_000);

  it.each([
    ["stale", record(ago(15 * MIN + 1_000), true)],
    ["stale", record(ago(-2 * MIN), true)],
    ["unhealthy", record(ago(MIN), false)],
    ["corrupt", '{"at":"2026-12-18T00:00'],
    ["corrupt", JSON.stringify({ at: "not a date", beat: true })],
    ["missing", undefined],
  ])(
    "no beat when the record is %s",
    async (kind, health) => {
      const { env } = setup(health);
      const state = await runOnce(env, { now: () => NOW, log });
      expect(state).toMatchObject({ status: "ok" });
      expect(hits).toBe(0);
      expect(decision()).toEqual([{ record: kind, sent: false }]);
    },
    60_000,
  );

  it("no beat when the run fails, even with a fresh healthy record", async () => {
    const { env } = setup(record(ago(MIN), true));
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      const state = await runOnce(env, { now: () => NOW, log });
      expect(state).toMatchObject({ status: "failed", reason: "lock_timeout" });
    } finally {
      await lock?.release();
    }
    expect(hits).toBe(0);
    expect(decision()).toEqual([{ record: "healthy", sent: false }]);
  }, 60_000);

  it("without HEARTBEAT_URL the record is still read and logged, nothing is sent", async () => {
    const { env } = setup(record(ago(MIN), true));
    await runOnce({ ...env, HEARTBEAT_URL: "" }, { now: () => NOW, log });
    expect(hits).toBe(0);
    expect(decision()).toEqual([{ record: "healthy", sent: false }]);
  }, 60_000);
});

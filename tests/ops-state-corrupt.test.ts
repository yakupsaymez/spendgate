import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acquireOpsLock } from "../src/db/ops-lock";
import { opsMain, tick } from "../src/db/ops-run";
import type { LogField } from "../src/server/log";
import { startBeatReceiver } from "./beat-receiver";
import { setupDocumentsSuite } from "./harness";

// AC23C.3 (#132), the ops side: a corrupt run.json is replaced by a run at once, `corruptAt` stays
// in the record until a later success and 2 h, and the process never exits.
const URL_ = process.env.DATABASE_URL as string;
const MIN = 60_000;
const HOUR = 60 * MIN;
// 12:00 UTC: the 03:00 Istanbul slot (00:00 UTC) is 12 h behind.
const T0 = Date.UTC(2026, 11, 22, 12);
const at = (ms: number) => new Date(T0 + ms);
const iso = (ms: number) => at(ms).toISOString();
/** Stands for file content: it must never reach a log line. */
const MARK = "content-marker";

describe("ops: corrupt run.json (AC23C.3)", () => {
  const { h } = setupDocumentsSuite("fake");
  let work = "";
  let n = 0;
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), "spendgate-ops-corrupt-"));
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  function setup(content?: unknown, extra: Record<string, string> = {}) {
    const dir = join(work, `case-${++n}`);
    const state = join(dir, "state");
    const file = join(state, "run.json");
    const backups = join(dir, "backups");
    mkdirSync(state, { recursive: true });
    const write = (c: unknown) =>
      writeFileSync(file, typeof c === "string" ? c : JSON.stringify(c));
    if (content !== undefined) write(content);
    const env: Record<string, string | undefined> = {
      DATABASE_URL: URL_,
      FILE_STORAGE_DIR: h.blobRoot,
      BACKUP_OUT_DIR: backups,
      OPS_STATE_DIR: state,
      MONITOR_STATE_DIR: join(dir, "monitor"),
      BACKUP_LOCK_WAIT_SEC: "0",
      BACKUP_OFFSITE: "disabled",
      ...extra,
    };
    const lines: { level: string; msg: string; fields: Record<string, LogField> }[] = [];
    const log = (
      level: "info" | "warn" | "error",
      msg: string,
      fields: Record<string, LogField> = {},
    ) => void lines.push({ level, msg, fields });
    /** Tours of the real loop at the given offsets; `prepare` runs ahead of each one. */
    const tours = async (offsets: number[], prepare: () => void = () => {}) => {
      const ctl = new AbortController();
      let i = 0;
      prepare();
      await opsMain(env, {
        now: () => at(offsets[i] as number),
        log,
        signal: ctl.signal,
        sleep: async () => {
          if (i + 1 === offsets.length) return ctl.abort();
          i += 1;
          prepare();
        },
      });
    };
    return {
      dir,
      env,
      file,
      lines,
      write,
      tours,
      tour: (ms: number) => tick(env, { now: () => at(ms), log }),
      read: () => JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>,
      count: (msg: string) => lines.filter((l) => l.msg === msg).length,
      copies: () =>
        existsSync(backups) ? readdirSync(backups).filter((f) => /Z$/.test(f)).length : 0,
    };
  }

  /** Not due by itself: today's run succeeded an hour ago. */
  const recent = { status: "ok", lastSuccessAt: iso(-HOUR), lastAttemptAt: iso(-HOUR) };

  it.each([
    ["invalid JSON", `{"status":"ok","x":"${MARK}`],
    ["an empty file", ""],
    ["null", "null"],
    ["an array", "[]"],
    ["a string", `"${MARK}"`],
    ["an unknown status", { ...recent, status: MARK }],
    ["no status", { ...recent, status: undefined }],
    ["an unreadable lastAttemptAt", { ...recent, lastAttemptAt: MARK }],
    ["an unreadable lastSuccessAt", { ...recent, lastSuccessAt: MARK }],
    ["an unreadable startedAt", { ...recent, startedAt: MARK }],
    ["an unreadable corruptAt", { ...recent, corruptAt: MARK }],
    ["a number as a date", { ...recent, lastSuccessAt: T0 - HOUR }],
    ["an empty text as a date", { ...recent, startedAt: "" }],
  ])(
    "%s: logged by reason only, corruptAt recorded, a run at once",
    async (_name, content) => {
      const c = setup(content);
      expect(await c.tour(0)).toMatchObject({ status: "ok" });
      expect(c.read()).toMatchObject({ status: "ok", lastSuccessAt: iso(0), corruptAt: iso(0) });
      expect(c.copies()).toBe(1);
      const logged = c.lines.filter((l) => l.msg === "ops.state_corrupt");
      expect(logged).toEqual([
        { level: "error", msg: "ops.state_corrupt", fields: { reason: expect.any(String) } },
      ]);
      expect(JSON.stringify(c.lines)).not.toContain(MARK);
    },
    60_000,
  );

  it("a file that cannot be read counts as corrupt for ops", async () => {
    const c = setup(recent);
    chmodSync(c.file, 0o000);
    expect(await c.tour(0)).toMatchObject({ status: "ok" });
    expect(c.read()).toMatchObject({ corruptAt: iso(0) });
    expect(c.count("ops.state_corrupt")).toBe(1);
  }, 60_000);

  it("a missing file is a first run, not a corrupt one", async () => {
    const c = setup();
    expect(await c.tour(0)).toMatchObject({ status: "ok" });
    expect(c.count("ops.state_corrupt")).toBe(0);
    expect(c.read()).not.toHaveProperty("corruptAt");
  }, 60_000);

  const base = { lastSuccessAt: iso(-25 * HOUR), lastAttemptAt: iso(-MIN), stamp: "S" };
  const done = { ...base, startedAt: iso(-MIN), finishedAt: iso(0), offsite: "configured" };
  it.each([
    ["running", { ...base, status: "running", startedAt: iso(-MIN), offsite: "disabled" }],
    ["ok", { ...done, status: "ok", lastSuccessAt: iso(-MIN), versionId: "v1" }],
    ["failed", { ...done, status: "failed", reason: "upload_failed" }],
    ["config_error", { ...base, status: "config_error", missing: ["BACKUP_S3_BUCKET"] }],
    ["running without startedAt", { ...base, status: "running" }],
    // Attempted a minute ago: B6 ignores the future success, but the retry waits its hour.
    ["future success", { ...base, status: "ok", lastSuccessAt: iso(72 * HOUR) }],
    ["null dates and an unknown field", { ...recent, startedAt: null, corruptAt: null, later: 1 }],
  ])("a valid %s record is left as it is", async (_name, content) => {
    const c = setup(content);
    expect(await c.tour(0)).toBeNull();
    expect(c.read()).toEqual(content);
    expect(c.count("ops.state_corrupt")).toBe(0);
  });

  it("an old record without lastAttemptAt or corruptAt is valid", async () => {
    const c = setup({ status: "ok", lastSuccessAt: iso(-HOUR) });
    expect(await c.tour(0)).toMatchObject({ status: "ok" });
    expect(c.count("ops.state_corrupt")).toBe(0);
    expect(c.read()).not.toHaveProperty("corruptAt");
  }, 60_000);

  it("carries corruptAt through a failed run to the retry; the old success is dropped", async () => {
    const c = setup({ ...recent, lastAttemptAt: MARK });
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      expect(await c.tour(0)).toMatchObject({ status: "failed", reason: "lock_timeout" });
    } finally {
      await lock?.release();
    }
    expect(c.read()).toMatchObject({ status: "failed", lastSuccessAt: null, corruptAt: iso(0) });
    expect(await c.tour(3 * HOUR)).toMatchObject({ status: "ok" });
    expect(c.read()).toMatchObject({ lastSuccessAt: iso(3 * HOUR), corruptAt: iso(0) });
  }, 60_000);

  it("a failed run on a valid record keeps the earlier lastSuccessAt", async () => {
    const c = setup({ ...base, status: "ok", lastAttemptAt: iso(-25 * HOUR) });
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      expect(await c.tour(0)).toMatchObject({ status: "failed", reason: "lock_timeout" });
    } finally {
      await lock?.release();
    }
    expect(c.read()).toMatchObject({
      status: "failed",
      lastSuccessAt: iso(-25 * HOUR),
      lastAttemptAt: iso(0),
    });
    expect(c.read()).not.toHaveProperty("corruptAt");
  }, 60_000);

  it("a file corrupt on every tour gives one run an hour, logged once per run", async () => {
    const c = setup();
    const corrupt = () => c.write("{");
    await c.tours([0, MIN, 30 * MIN, HOUR - 1], corrupt);
    expect([c.copies(), c.count("ops.state_corrupt")]).toEqual([1, 1]);
    // Not rewritten either: the monitor keeps seeing the corrupt file.
    expect(readFileSync(c.file, "utf8")).toBe("{");
    const d = setup();
    await d.tours([0, MIN, HOUR], () => d.write("{"));
    expect([d.copies(), d.count("ops.state_corrupt")]).toEqual([2, 2]);
  }, 60_000);

  it("a clock step back does not extend the hour", async () => {
    const c = setup();
    await c.tours([0, -48 * HOUR], () => c.write("{"));
    expect(c.copies()).toBe(2);
  }, 60_000);

  it("without a writable run.json no backup starts and the process lives", async () => {
    const c = setup();
    // A directory in its place: neither readable as a file nor replaceable by a rename.
    mkdirSync(join(c.file, "x"), { recursive: true });
    await c.tours([0, MIN, 2 * MIN]);
    expect(c.count("ops.tour")).toBe(3);
    expect(c.count("ops.step")).toBe(0);
    expect(c.copies()).toBe(0);
  });

  it("with a configuration error the process lives and records both", async () => {
    const c = setup(`{"x":"${MARK}`, { FILE_STORAGE_DIR: "" });
    await c.tours([0, MIN, 2 * MIN]);
    expect(c.read()).toMatchObject({
      status: "config_error",
      missing: ["FILE_STORAGE_DIR"],
      lastSuccessAt: null,
      corruptAt: iso(0),
    });
    expect(c.count("ops.state_corrupt")).toBe(1);
    expect(JSON.stringify(c.lines)).not.toContain(MARK);
    expect(c.copies()).toBe(0);
  });

  it("with a configuration error and an unwritable run.json the process lives", async () => {
    const c = setup(undefined, { FILE_STORAGE_DIR: "" });
    mkdirSync(join(c.file, "x"), { recursive: true });
    await c.tours([0, MIN]);
    expect(c.count("ops.config_error")).toBe(1);
    expect(c.count("ops.tour")).toBe(1);
  });

  it("removes corruptAt on the first tour after a success and 2 h, and only that field", async () => {
    const record = { ...done, ...recent, versionId: "v1", later: { a: 1 } };
    const c = setup({ ...record, corruptAt: iso(0) });
    expect(await c.tour(2 * HOUR - 1)).toBeNull();
    expect(c.read()).toEqual({ ...record, corruptAt: iso(0) });
    expect(await c.tour(2 * HOUR)).toBeNull();
    expect(c.read()).toEqual(record);
    // The clock steps back afterwards: nothing brings it back.
    expect(await c.tour(HOUR)).toBeNull();
    expect(c.read()).toEqual(record);
  });

  it("keeps corruptAt while no backup succeeded, however old it is", async () => {
    const record = { ...recent, status: "failed", lastSuccessAt: null, corruptAt: iso(-9 * HOUR) };
    const c = setup({ ...record, lastAttemptAt: iso(-MIN) });
    expect(await c.tour(0)).toBeNull();
    expect(c.read()).toMatchObject({ corruptAt: iso(-9 * HOUR) });
  });

  it("pulls a corruptAt more than a minute in the future to now", async () => {
    const c = setup({ ...recent, corruptAt: iso(MIN) });
    await c.tour(0);
    expect(c.read()).toMatchObject({ corruptAt: iso(MIN) });
    c.write({ ...recent, corruptAt: iso(MIN + 1) });
    await c.tour(0);
    expect(c.read()).toEqual({ ...recent, corruptAt: iso(0) });
  });

  it("a repair run never beats on an older healthy record; the run after the clear does", async () => {
    const beats = await startBeatReceiver();
    try {
      const c = setup("{", { HEARTBEAT_URL: `${beats.origin}/ping/x` });
      const health = (ms: number) =>
        writeFileSync(
          join(c.dir, "monitor", "health.json"),
          JSON.stringify({ at: iso(ms), beat: true }),
        );
      mkdirSync(join(c.dir, "monitor"));
      health(-MIN);
      expect(await c.tour(0)).toMatchObject({ status: "ok" });
      expect(beats.count()).toBe(0);
      health(13 * HOUR - MIN);
      expect(await c.tour(13 * HOUR)).toMatchObject({ status: "ok" });
      expect(c.read()).not.toHaveProperty("corruptAt");
      expect(beats.count()).toBe(1);
    } finally {
      await beats.close();
    }
  }, 60_000);
});

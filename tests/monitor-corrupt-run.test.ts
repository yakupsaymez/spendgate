import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { opsMain, tick } from "../src/db/ops-run";
import { createMonitor } from "../src/server/monitor";
import { startBeatReceiver } from "./beat-receiver";
import { startPlaintextAuthSmtp } from "./fake-smtp";

// AC23C.3 (#132), the monitor side: a corrupt run.json raises stale_backup without the 26 h wait,
// and one e-mail goes out whether ops or the monitor saw the file first.
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 22, 12);
const at = (ms: number) => new Date(T0 + ms);
const iso = (ms: number) => at(ms).toISOString();
const MAIL = "Subject: SpendGate alert: stale_backup";

describe("monitor: corrupt run.json (AC23C.3)", () => {
  let dir = "";
  let clock = at(0);
  let logs: { msg: string; fields: Record<string, unknown> }[] = [];
  let smtp: Awaited<ReturnType<typeof startPlaintextAuthSmtp>>;
  let beats: Awaited<ReturnType<typeof startBeatReceiver>>;
  const file = () => join(dir, "ops", "run.json");
  const write = (c: unknown) =>
    writeFileSync(file(), typeof c === "string" ? c : JSON.stringify(c));
  const run = () => JSON.parse(readFileSync(file(), "utf8")) as Record<string, unknown>;
  const health = () => JSON.parse(readFileSync(join(dir, "monitor", "health.json"), "utf8"));
  const subjects = () => smtp.lines.filter((l) => l.startsWith("Subject:"));

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "spendgate-monitor-corrupt-"));
    mkdirSync(join(dir, "ops"));
    clock = at(0);
    logs = [];
    smtp = await startPlaintextAuthSmtp();
    beats = await startBeatReceiver();
  });
  afterEach(async () => {
    await smtp.close();
    await beats.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** A new monitor each time: the suppression must come from the state files, not from memory. */
  const tour = async (ms: number, port = smtp.port) => {
    clock = at(ms);
    const m = createMonitor({
      now: () => clock,
      stateDir: join(dir, "monitor"),
      opsStateDir: join(dir, "ops"),
      alerts: {
        to: "ops@monitor.test",
        smtp: {
          host: "127.0.0.1",
          port,
          user: undefined,
          pass: undefined,
          from: "SpendGate Ops <ops@monitor.test>",
          allowPlaintext: false,
        },
      },
      heartbeatUrl: `${beats.origin}/ping/x`,
      maxBackupAgeMs: 26 * HOUR,
      workerFailedToursLimit: 3,
      probeEveryMs: 60 * MIN,
      workerFailedTours: () => 0,
      deadLetters: async () => 0,
      log: (_level, msg, fields = {}) => logs.push({ msg, fields }),
    });
    await m.probe();
    return m.tour();
  };

  /** ops with a database that cannot be reached: the run fails at once, its record is real. */
  const opsEnv = () => ({
    DATABASE_URL: "postgres://unused.invalid/spendgate_test",
    FILE_STORAGE_DIR: join(dir, "store"),
    BACKUP_OUT_DIR: join(dir, "backups"),
    OPS_STATE_DIR: join(dir, "ops"),
    MONITOR_STATE_DIR: join(dir, "monitor"),
    BACKUP_OFFSITE: "disabled",
  });
  const ops = (ms: number) => tick(opsEnv(), { now: () => at(ms), log: () => {} });

  const ok = { status: "ok", lastSuccessAt: iso(-HOUR), lastAttemptAt: iso(-HOUR) };
  const repaired = { status: "ok", lastSuccessAt: iso(0), lastAttemptAt: iso(0) };
  const open = { failed: false, active: ["stale_backup"], beat: false };
  const closed = { failed: false, active: [], beat: true };

  it.each([
    ["invalid JSON", "{not json"],
    ["an empty file", ""],
    ["null", "null"],
    ["an unknown status", { ...ok, status: "maybe" }],
    ["an unreadable lastAttemptAt", { ...ok, lastAttemptAt: "yesterday" }],
    ["an unreadable lastSuccessAt", { ...ok, lastSuccessAt: "yesterday" }],
    ["a number as a date", { ...ok, lastSuccessAt: T0 }],
  ])("%s seen before ops repairs it: open at once, one mail, no beat", async (_name, content) => {
    write(content);
    expect(await tour(0)).toMatchObject({ ...open, sent: ["stale_backup"] });
    expect(health()).toMatchObject({ beat: false });
    expect(await tour(5 * MIN)).toMatchObject({ ...open, sent: [] });
    expect(subjects()).toEqual([MAIL]);
    expect(beats.count()).toBe(0);
    expect(logs.some((l) => l.msg === "monitor tour failed")).toBe(false);
  });

  it("ops repairs the file first: the alert still goes, once, until a success and 2 h", async () => {
    write("{");
    await ops(0);
    expect(run()).toMatchObject({ status: "failed", corruptAt: iso(0) });
    expect(await tour(MIN)).toMatchObject({ ...open, sent: ["stale_backup"] });
    // A later success alone does not close it, nor does the time alone.
    write({ ...run(), status: "ok", lastSuccessAt: iso(HOUR), lastAttemptAt: iso(HOUR) });
    expect(await tour(2 * HOUR - 1)).toMatchObject({ ...open, sent: [] });
    expect(await tour(2 * HOUR)).toMatchObject(closed);
    expect(subjects()).toEqual([MAIL]);
  });

  it("the monitor sees it first, then the repaired record: no second mail", async () => {
    write("{");
    await tour(0);
    write({ ...repaired, corruptAt: iso(MIN) });
    expect(await tour(5 * MIN)).toMatchObject({ ...open, sent: [] });
    expect(subjects()).toEqual([MAIL]);
  });

  it("a running record does not defer it", async () => {
    write({ ...repaired, status: "running", startedAt: iso(0), corruptAt: iso(0) });
    expect(await tour(MIN)).toMatchObject(open);
  });

  it("goes out on the next tour when the alert SMTP was down on the first", async () => {
    write({ ...repaired, corruptAt: iso(0) });
    expect(await tour(MIN, 1)).toMatchObject({ ...open, sent: [] });
    expect(await tour(6 * MIN)).toMatchObject({ ...open, sent: ["stale_backup"] });
    expect(subjects()).toEqual([MAIL]);
  });

  it("with an ops configuration error it stays open until a backup succeeds", async () => {
    write("{");
    const ctl = new AbortController();
    await opsMain(
      { ...opsEnv(), FILE_STORAGE_DIR: "" },
      { now: () => at(0), log: () => {}, signal: ctl.signal, sleep: async () => ctl.abort() },
    );
    expect(run()).toMatchObject({ status: "config_error", corruptAt: iso(0) });
    expect(await tour(MIN)).toMatchObject(open);
    expect(await tour(9 * HOUR)).toMatchObject(open);
    write({ ...repaired, lastSuccessAt: iso(9 * HOUR), corruptAt: iso(0) });
    expect(await tour(9 * HOUR + MIN)).toMatchObject(closed);
    expect(subjects()).toEqual([MAIL]);
  });

  it("a corruptAt in the future is open, but ops keeps it from staying open for ever", async () => {
    write({ ...ok, corruptAt: iso(72 * HOUR) });
    expect(await tour(0)).toMatchObject(open);
    await ops(0);
    expect(run()).toMatchObject({ corruptAt: iso(0) });
    expect(await tour(2 * HOUR)).toMatchObject(closed);
    await ops(2 * HOUR);
    expect(run()).toEqual(ok);
    // The clock steps back an hour and a half: the condition does not come back.
    expect(await tour(30 * MIN)).toMatchObject({ failed: false, active: [] });
    expect(subjects()).toEqual([MAIL]);
  });

  it("a file the API cannot read is unknown, not corrupt", async () => {
    write(ok);
    chmodSync(file(), 0o000);
    expect(await tour(0)).toMatchObject({ failed: true, active: [], beat: false });
    const line = logs.find((l) => l.msg === "monitor tour failed");
    expect(line?.fields).toMatchObject({ input: "run" });
    expect(subjects()).toEqual([]);
  });

  it("no file yet and a running record without startedAt are both valid", async () => {
    expect(await tour(0)).toMatchObject(closed);
    write({ ...ok, status: "running" });
    expect(await tour(MIN)).toMatchObject(closed);
    // It defers nothing: the ordinary 26 h rule applies.
    write({ ...ok, status: "running", lastSuccessAt: iso(-30 * HOUR) });
    expect(await tour(2 * MIN)).toMatchObject(open);
  });
});

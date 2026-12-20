import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { type AddressInfo, connect, createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMonitor, startMonitor } from "../src/server/monitor";
import { startBeatReceiver } from "./beat-receiver";
import { startPlaintextAuthSmtp } from "./fake-smtp";

// ADR-0015 §5 (AC22.6, AC22.7, B9): the monitor shell, with a fake SMTP and a local HTTP receiver.
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 17, 12);
const NOW = new Date(T0);
const ago = (ms: number) => new Date(T0 - ms);

describe("monitor shell (AC22.6, AC22.7, persistent start)", () => {
  let dir = "";
  let clock = NOW;
  let logs: { level: string; msg: string; fields: Record<string, unknown> }[] = [];
  let smtp: Awaited<ReturnType<typeof startPlaintextAuthSmtp>>;
  let beats: Awaited<ReturnType<typeof startBeatReceiver>>;
  const opsDir = () => join(dir, "ops");
  const monitorDir = () => join(dir, "monitor");
  const writeRun = (run: Record<string, unknown>) => {
    mkdirSync(opsDir(), { recursive: true });
    writeFileSync(join(opsDir(), "run.json"), JSON.stringify(run));
  };
  const mails = () => smtp.lines.filter((l) => l === ".").length;
  const subjects = () => smtp.lines.filter((l) => l.startsWith("Subject:"));

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "spendgate-monitor-"));
    clock = NOW;
    logs = [];
    smtp = await startPlaintextAuthSmtp();
    beats = await startBeatReceiver();
  });
  afterEach(async () => {
    await smtp.close();
    await beats.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const smtpOpts = () => ({
    host: "127.0.0.1",
    port: smtp.port,
    user: undefined,
    pass: undefined,
    from: "SpendGate Ops <ops@monitor.test>",
    allowPlaintext: false,
  });
  const monitor = (over: Partial<Parameters<typeof createMonitor>[0]> = {}) =>
    createMonitor({
      now: () => clock,
      stateDir: monitorDir(),
      opsStateDir: opsDir(),
      alerts: { to: "ops@monitor.test", smtp: smtpOpts() },
      heartbeatUrl: `${beats.origin}/ping/heartbeat-secret`,
      maxBackupAgeMs: 26 * HOUR,
      workerFailedToursLimit: 3,
      probeEveryMs: 60 * MIN,
      workerFailedTours: () => 0,
      deadLetters: async () => 0,
      log: (level, msg, fields = {}) => logs.push({ level, msg, fields }),
      ...over,
    });

  it("keeps the stale backup clock across restarts: 25 h apart, an alert after 26 h", async () => {
    writeRun({ status: "config_error", lastSuccessAt: null, lastAttemptAt: null });
    await monitor().tour();
    clock = new Date(T0 + 25 * HOUR);
    await monitor().tour();
    expect(mails()).toBe(0);
    clock = new Date(T0 + 26 * HOUR + 1);
    const report = await monitor().tour();
    expect(report.sent).toEqual(["stale_backup"]);
    expect(mails()).toBe(1);
    expect(subjects()).toEqual(["Subject: SpendGate alert: stale_backup"]);
    expect(smtp.lines.join("\n")).not.toContain("heartbeat-secret");
  });

  it("fails the tour, never beats and keeps the file when the start record is corrupt", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    const healthy = await monitor({ alerts: "disabled" }).tour();
    expect(healthy).toMatchObject({ failed: false, beat: true });
    expect(beats.count()).toBe(1);

    for (const corrupt of ["{not json", JSON.stringify({ startedAt: "yesterday" })]) {
      writeFileSync(join(monitorDir(), "started.json"), corrupt);
      logs = [];
      clock = new Date(clock.getTime() + 5 * MIN);
      const report = await monitor({ alerts: "disabled" }).tour();
      expect(report).toMatchObject({ failed: true, beat: false });
      expect(beats.count()).toBe(1);
      expect(readFileSync(join(monitorDir(), "started.json"), "utf8")).toBe(corrupt);
      const line = logs.find((l) => l.msg === "monitor tour failed");
      expect(line?.fields.err).toMatch(/^[A-Za-z]+Error$/);
      expect(JSON.stringify(logs)).not.toContain(dir);
      expect(JSON.stringify(logs)).not.toContain("yesterday");
    }
  });

  it("fails the tour and never beats when the start record cannot be written", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    writeFileSync(join(dir, "not-a-dir"), "");
    const report = await monitor({
      alerts: "disabled",
      stateDir: join(dir, "not-a-dir", "monitor"),
    }).tour();
    expect(report).toMatchObject({ failed: true, beat: false });
    expect(beats.count()).toBe(0);
    const line = logs.find((l) => l.msg === "monitor tour failed");
    expect(line?.fields.err).toMatch(/^Error( code=[A-Z]+)?$/);
    expect(JSON.stringify(logs)).not.toContain(dir);
  });

  it("mails each of the four conditions once, also after a restart, and again on return", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(27 * HOUR).toISOString(), lastAttemptAt: null });
    writeFileSync(join(opsDir(), "cert.json"), JSON.stringify({ status: "WARN", checkedAt: NOW }));
    let dead = 2;
    const failing = () => monitor({ workerFailedTours: () => 3, deadLetters: async () => dead });
    await failing().tour();
    expect(subjects()).toEqual(
      ["stale_backup", "worker_failing", "dead_letters", "certificate"].map(
        (id) => `Subject: SpendGate alert: ${id}`,
      ),
    );
    expect(smtp.lines).toContain("Count: 2");
    const same = failing();
    await same.tour();
    await failing().tour();
    expect(mails()).toBe(4);
    dead = 0;
    await same.tour();
    dead = 2;
    await same.tour();
    expect(mails()).toBe(5);
    expect(subjects().at(-1)).toBe("Subject: SpendGate alert: dead_letters");
  });

  // ADR-0016 §9: an enabled test root alerts once (kept across a restart); a tagged stack never.
  it("mails signature_test_root once on an untagged stack, never on the live check's", async () => {
    await monitor({ signatureTestRoot: true, subjectTag: "livecheck" }).tour();
    expect(mails()).toBe(0);
    await monitor({ signatureTestRoot: true }).tour();
    await monitor({ signatureTestRoot: true }).tour();
    expect(subjects()).toEqual(["Subject: SpendGate alert: signature_test_root"]);
  });

  it("logs a condition once while the channel is disabled, again on its return, not after a restart", async () => {
    writeRun({ status: "config_error", lastSuccessAt: null, lastAttemptAt: null });
    const disabled = () => monitor({ alerts: "disabled" });
    await disabled().tour();
    const lines = () => logs.filter((l) => l.msg === "monitor conditions");
    expect(lines()).toHaveLength(0);

    clock = new Date(T0 + 26 * HOUR + 1);
    const m = disabled();
    for (let i = 0; i < 3; i += 1) {
      expect(await m.tour()).toMatchObject({ failed: false, active: ["stale_backup"] });
      clock = new Date(clock.getTime() + 5 * MIN);
    }
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatchObject({ level: "warn", fields: { active: "stale_backup" } });

    await disabled().tour();
    expect(lines()).toHaveLength(1);

    writeRun({ status: "ok", lastSuccessAt: clock.toISOString(), lastAttemptAt: null });
    expect(await m.tour()).toMatchObject({ active: [] });
    clock = new Date(clock.getTime() + 27 * HOUR);
    expect(await m.tour()).toMatchObject({ active: ["stale_backup"] });
    expect(lines()).toHaveLength(2);
    expect(mails()).toBe(0);
  });

  it("records nothing while the alert SMTP is down, then mails exactly once (B9)", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    const down = await startPlaintextAuthSmtp();
    await down.close();
    const alerts = (port: number) => ({
      to: "ops@monitor.test",
      smtp: {
        host: "127.0.0.1",
        port,
        user: undefined,
        pass: undefined,
        from: "o@t",
        allowPlaintext: false,
      },
    });
    const report = await monitor({ alerts: alerts(down.port), deadLetters: async () => 1 }).tour();
    expect(report).toMatchObject({
      failed: false,
      active: ["dead_letters"],
      sent: [],
      beat: false,
    });
    expect(logs.find((l) => l.msg === "monitor alert failed")?.fields).toMatchObject({
      condition: "dead_letters",
    });
    expect(JSON.stringify(logs)).not.toContain("ops@monitor.test");
    await monitor({ deadLetters: async () => 1 }).tour();
    await monitor({ deadLetters: async () => 1 }).tour();
    expect(mails()).toBe(1);
  });

  it("beats only after a good probe, with no condition and a heartbeat URL (AC22.7, B7)", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    const m = monitor();
    expect(await m.tour()).toMatchObject({ beat: false });
    await m.probe();
    const ehlo = () => smtp.lines.filter((l) => l.startsWith("EHLO")).length;
    expect(ehlo()).toBe(1);
    await m.probe();
    expect(ehlo()).toBe(1);
    expect(await m.tour()).toMatchObject({ beat: true });
    expect(beats.count()).toBe(1);
    expect(await monitor({ heartbeatUrl: undefined, alerts: "disabled" }).tour()).toMatchObject({
      beat: false,
    });
    const active = monitor({ deadLetters: async () => 1 });
    await active.probe();
    expect(await active.tour()).toMatchObject({ beat: false });
    expect(beats.count()).toBe(1);
    expect(mails()).toBe(1);
    clock = new Date(T0 + 2 * HOUR + 1);
    expect(await m.tour()).toMatchObject({ beat: false });
    expect(JSON.stringify(logs)).not.toContain("heartbeat-secret");
  });

  it("writes the health record for ops every tour, whole, with or without a URL (C8b)", async () => {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    const health = () => JSON.parse(readFileSync(join(monitorDir(), "health.json"), "utf8"));
    const inode = () => statSync(join(monitorDir(), "health.json")).ino;
    const m = monitor({ heartbeatUrl: undefined });
    await m.tour();
    expect(health()).toEqual({ at: NOW.toISOString(), beat: false });
    const first = inode();
    await m.probe();
    clock = new Date(T0 + 5 * MIN);
    expect(await m.tour()).toMatchObject({ beat: false });
    // The record is the pure decision; the URL decides only whether the monitor itself sends.
    expect(health()).toEqual({ at: clock.toISOString(), beat: true });
    // Written beside and renamed: a reader never sees half a file, and no temp file stays.
    expect(inode()).not.toBe(first);
    expect(readdirSync(monitorDir()).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    // A failed tour says "do not beat"; the last healthy record is not left to look fresh.
    writeFileSync(join(monitorDir(), "started.json"), "{not json");
    clock = new Date(T0 + 10 * MIN);
    expect(await m.tour()).toMatchObject({ failed: true });
    expect(health()).toEqual({ at: clock.toISOString(), beat: false });
  });

  /** C8b item 2: drives startMonitor's timers by hand; returns the minute of the first beat. */
  async function firstBeatMinute(refusedProbes: number): Promise<number | null> {
    writeRun({ status: "ok", lastSuccessAt: ago(HOUR).toISOString(), lastAttemptAt: null });
    let refused = 0;
    const gate = createNetServer((socket) => {
      if (refused++ < refusedProbes) return void socket.destroy();
      socket.pipe(connect(smtp.port, "127.0.0.1")).pipe(socket);
    });
    await new Promise<void>((resolve) => gate.listen(0, "127.0.0.1", resolve));
    const port = (gate.address() as AddressInfo).port;
    const timers = new Map<number, () => unknown>();
    try {
      const m = monitor({ alerts: { to: "ops@monitor.test", smtp: { ...smtpOpts(), port } } });
      await startMonitor(m, { intervalMs: 5 * MIN, every: (ms, fn) => void timers.set(ms, fn) });
      if (beats.count() > 0) return 0;
      for (let s = 30; s <= 35 * 60; s += 30) {
        clock = new Date(T0 + s * 1_000);
        await timers.get(30_000)?.();
        if (s % 300 === 0) await timers.get(5 * MIN)?.();
        if (beats.count() > 0) return s / 60;
      }
      return null;
    } finally {
      gate.close();
    }
  }

  it("beats on the first tour after a start: the probe runs first (C8b, guard)", async () => {
    expect(await firstBeatMinute(0)).toBe(0);
  });

  it("a failing start probe retries 30 s apart; the beat is back well inside 35 min", async () => {
    // Attempts at 0, 0:30, 1:00 refused; the 5 min back-off probes at 6:00; the 10 min tour beats.
    expect(await firstBeatMinute(3)).toBe(10);
  });
});

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMonitor } from "../src/server/monitor";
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

  const monitor = (over: Partial<Parameters<typeof createMonitor>[0]> = {}) =>
    createMonitor({
      now: () => clock,
      stateDir: monitorDir(),
      opsStateDir: opsDir(),
      alerts: {
        to: "ops@monitor.test",
        smtp: {
          host: "127.0.0.1",
          port: smtp.port,
          user: undefined,
          pass: undefined,
          from: "SpendGate Ops <ops@monitor.test>",
          allowPlaintext: false,
        },
      },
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
});

async function startBeatReceiver() {
  let hits = 0;
  const server = createHttpServer((req, res) => {
    hits += 1;
    req.resume();
    res.end("OK");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    count: () => hits,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

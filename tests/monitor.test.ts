import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  activeConditions,
  type MonitorInput,
  nextProbeAt,
  planAlerts,
  shouldBeat,
  smtpReachable,
} from "../src/domain/monitor";
import { createMonitor } from "../src/server/monitor";
import { startPlaintextAuthSmtp } from "./fake-smtp";

// ADR-0015 §5 (AC22.6, AC22.7, B6, B7, B9, B10): the pure side of the monitor.
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 17, 12);
const NOW = new Date(T0);
const ago = (ms: number) => new Date(T0 - ms);

const healthy: MonitorInput = {
  now: NOW,
  startedAt: ago(48 * HOUR),
  backup: { lastSuccessAt: ago(2 * HOUR), runningSince: null },
  maxBackupAgeMs: 26 * HOUR,
  workerFailedTours: 0,
  workerFailedToursLimit: 3,
  deadLetters: 0,
  cert: { status: "OK", checkedAt: ago(HOUR) },
};
const ids = (input: MonitorInput) => activeConditions(input).map((c) => c.id);

describe("activeConditions (AC22.6, B10)", () => {
  it("is empty on a healthy installation", () => {
    expect(ids(healthy)).toEqual([]);
  });

  it("raises a stale backup after 26 h, measured from start when no backup ever succeeded", () => {
    const at = (lastSuccessAt: Date | null) =>
      ids({ ...healthy, backup: { lastSuccessAt, runningSince: null } });
    expect(at(ago(26 * HOUR))).toEqual([]);
    expect(at(ago(26 * HOUR + 1))).toEqual(["stale_backup"]);
    expect(at(null)).toEqual(["stale_backup"]);
    const fresh = { ...healthy, startedAt: ago(HOUR) };
    expect(ids({ ...fresh, backup: { lastSuccessAt: null, runningSince: null } })).toEqual([]);
  });

  it("defers a stale backup while a run younger than 1 h is recorded (B6)", () => {
    const lastSuccessAt = ago(30 * HOUR);
    expect(ids({ ...healthy, backup: { lastSuccessAt, runningSince: ago(59 * MIN) } })).toEqual([]);
    expect(ids({ ...healthy, backup: { lastSuccessAt, runningSince: ago(61 * MIN) } })).toEqual([
      "stale_backup",
    ]);
  });

  it("raises failing worker tours at the limit and dead letters above zero, with counts only", () => {
    expect(ids({ ...healthy, workerFailedTours: 2 })).toEqual([]);
    expect(activeConditions({ ...healthy, workerFailedTours: 3, deadLetters: 2 })).toEqual([
      { id: "worker_failing", count: 3 },
      { id: "dead_letters", count: 2 },
    ]);
  });

  it("raises WARN and FAIL certificates, ignores a result older than 48 h or none", () => {
    const cert = (status: "WARN" | "FAIL", age: number) =>
      ids({ ...healthy, cert: { status, checkedAt: ago(age) } });
    expect(cert("WARN", HOUR)).toEqual(["certificate"]);
    expect(cert("FAIL", 47 * HOUR)).toEqual(["certificate"]);
    expect(cert("FAIL", 49 * HOUR)).toEqual([]);
    expect(ids({ ...healthy, cert: null })).toEqual([]);
  });
});

describe("planAlerts: one e-mail per failure (AC22.6, B9)", () => {
  const stale = [{ id: "stale_backup" as const }];

  it("sends a new condition once, then nothing while it stays active", () => {
    expect(planAlerts(stale, [])).toEqual({ send: stale, notified: [] });
    expect(planAlerts(stale, ["stale_backup"])).toEqual({ send: [], notified: ["stale_backup"] });
  });

  it("forgets a cleared condition, so its return is a new e-mail", () => {
    expect(planAlerts([], ["stale_backup"])).toEqual({ send: [], notified: [] });
    expect(planAlerts(stale, [])).toMatchObject({ send: stale });
  });

  it("keeps a condition out of the notified set until its e-mail is sent", () => {
    // The caller adds ids only after a successful send; an unsent one is planned again.
    const plan = planAlerts(stale, []);
    expect(plan.notified).not.toContain("stale_backup");
    expect(planAlerts(stale, plan.notified).send).toEqual(stale);
  });
});

describe("heartbeat and SMTP probe (AC22.7, K3, B7)", () => {
  const beat = {
    now: NOW,
    active: [],
    tourFailed: false,
    alerts: "configured" as const,
    lastProbeOkAt: ago(HOUR),
  };

  it("beats only on a healthy tour with no active condition and a reachable alert SMTP", () => {
    expect(shouldBeat(beat)).toBe(true);
    expect(shouldBeat({ ...beat, active: [{ id: "dead_letters", count: 1 }] })).toBe(false);
    expect(shouldBeat({ ...beat, tourFailed: true })).toBe(false);
    expect(shouldBeat({ ...beat, lastProbeOkAt: ago(2 * HOUR + 1) })).toBe(false);
    expect(shouldBeat({ ...beat, lastProbeOkAt: null })).toBe(false);
    expect(shouldBeat({ ...beat, alerts: "disabled", lastProbeOkAt: null })).toBe(true);
  });

  it("counts the alert SMTP reachable for 2 h after a successful probe or sent alert", () => {
    expect(smtpReachable(ago(2 * HOUR), NOW)).toBe(true);
    expect(smtpReachable(ago(2 * HOUR + 1), NOW)).toBe(false);
  });

  it("probes every 60 min, retries 3 times 30 s apart, then backs off 5, 10, 20, 60 min", () => {
    const after = (failures: number) =>
      nextProbeAt({ lastAttemptAt: NOW, failures }, 60 * MIN) - T0;
    expect(after(0)).toBe(60 * MIN);
    expect([1, 2].map(after)).toEqual([30_000, 30_000]);
    expect([3, 4, 5, 6, 9].map(after)).toEqual([5, 10, 20, 60, 60].map((m) => m * MIN));
    expect(nextProbeAt({ lastAttemptAt: null, failures: 0 }, 60 * MIN)).toBe(0);
  });
});

// ADR-0015 §5, "C6 — sapma": the shell reads real state files, sends through a loopback SMTP and
// beats to a local HTTP receiver. Time comes from the test clock.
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

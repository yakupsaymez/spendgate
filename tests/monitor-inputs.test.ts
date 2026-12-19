import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer as createNetServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMonitor } from "../src/server/monitor";
import { startBeatReceiver } from "./beat-receiver";
import { startPlaintextAuthSmtp } from "./fake-smtp";

// Review decision 1 (AC22.6): an input that cannot be read leaves only its own condition
// unevaluated; the others are still mailed, and the tour still counts as failed (no beat).
// Review decision 9 (B7): one alert SMTP probe at a time.
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 18, 12);

describe("monitor inputs read one by one (review 1) and a single probe (review 9)", () => {
  let dir = "";
  let clock = new Date(T0);
  let logs: { level: string; msg: string; fields: Record<string, unknown> }[] = [];
  let smtp: Awaited<ReturnType<typeof startPlaintextAuthSmtp>>;
  let beats: Awaited<ReturnType<typeof startBeatReceiver>>;
  const opsDir = () => join(dir, "ops");
  const monitorDir = () => join(dir, "monitor");
  const subjects = () => smtp.lines.filter((l) => l.startsWith("Subject:"));
  const health = () => JSON.parse(readFileSync(join(monitorDir(), "health.json"), "utf8"));

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "spendgate-monitor-inputs-"));
    clock = new Date(T0);
    logs = [];
    smtp = await startPlaintextAuthSmtp();
    beats = await startBeatReceiver();
    mkdirSync(opsDir(), { recursive: true });
    const recent = new Date(T0 - HOUR).toISOString();
    writeFileSync(
      join(opsDir(), "run.json"),
      JSON.stringify({ status: "ok", lastSuccessAt: recent }),
    );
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

  it("mails worker_failing once while the dead letter query fails; the tour fails, no beat", async () => {
    const down = monitor({
      workerFailedTours: () => 3,
      deadLetters: () => Promise.reject(new Error("connection refused: postgres://u:p@db/x")),
    });
    await down.probe();
    for (let i = 0; i < 3; i += 1) {
      const report = await down.tour();
      expect(report).toMatchObject({ failed: true, active: ["worker_failing"], beat: false });
      clock = new Date(clock.getTime() + 5 * MIN);
    }
    expect(subjects()).toEqual(["Subject: SpendGate alert: worker_failing"]);
    expect(beats.count()).toBe(0);
    expect(health()).toMatchObject({ beat: false });
    const failed = logs.filter((l) => l.msg === "monitor tour failed");
    expect(failed[0]?.fields).toEqual({ input: "dead_letters", err: "Error" });
    expect(JSON.stringify(logs)).not.toContain("postgres://");
  });

  it("keeps an unreadable condition's suppression: no second mail when it reads again", async () => {
    let dead: () => Promise<number> = async () => 2;
    const m = monitor({ deadLetters: () => dead() });
    await m.tour();
    expect(subjects()).toEqual(["Subject: SpendGate alert: dead_letters"]);
    dead = () => Promise.reject(new Error("db down"));
    expect(await m.tour()).toMatchObject({ failed: true, active: [] });
    dead = async () => 2;
    expect(await m.tour()).toMatchObject({ failed: false, active: ["dead_letters"], sent: [] });
    expect(subjects()).toHaveLength(1);
  });

  it("evaluates the other conditions when an ops state file is corrupt", async () => {
    writeFileSync(join(opsDir(), "cert.json"), "{not json");
    const report = await monitor({ deadLetters: async () => 1 }).tour();
    expect(report).toMatchObject({ failed: true, active: ["dead_letters"], beat: false });
    expect(subjects()).toEqual(["Subject: SpendGate alert: dead_letters"]);
    expect(logs.find((l) => l.msg === "monitor tour failed")?.fields).toEqual({
      input: "cert",
      err: "SyntaxError",
    });
  });

  it("tags the subject of a live check's alert; production's subject has no tag (#124)", async () => {
    await monitor({ deadLetters: async () => 1, subjectTag: "livecheck" }).tour();
    expect(subjects()).toEqual(["Subject: SpendGate alert [livecheck]: dead_letters"]);
    rmSync(monitorDir(), { recursive: true, force: true });
    await monitor({ deadLetters: async () => 1 }).tour();
    expect(subjects().at(-1)).toBe("Subject: SpendGate alert: dead_letters");
  });

  it("never runs two probes at once: a slow verify is not joined by the 30 s timer", async () => {
    const sockets: Socket[] = [];
    const silent = createNetServer((s) => void sockets.push(s));
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const port = (silent.address() as AddressInfo).port;
    try {
      const m = monitor({
        alerts: {
          to: "ops@monitor.test",
          smtp: {
            host: "127.0.0.1",
            port,
            user: undefined,
            pass: undefined,
            from: "o@t",
            allowPlaintext: false,
          },
        },
      });
      const first = m.probe();
      await until(() => sockets.length === 1);
      clock = new Date(T0 + 30_000);
      const second = m.probe();
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(sockets).toHaveLength(1);
      for (const s of sockets) s.destroy();
      await Promise.all([first, second]);
      expect(logs.filter((l) => l.msg === "alert smtp probe failed")).toHaveLength(1);
    } finally {
      silent.close();
    }
  });
});

async function until(ok: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 10));
  if (!ok()) throw new Error("condition not reached");
}

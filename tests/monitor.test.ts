import { describe, expect, it } from "vitest";
import {
  activeConditions,
  type MonitorInput,
  nextProbeAt,
  planAlerts,
  shouldBeat,
  smtpReachable,
} from "../src/domain/monitor";

// ADR-0015 §5 (AC22.6, AC22.7, B6, B7, B9, B10): the pure side of the monitor.
// The shell's tests are in tests/monitor-shell.test.ts.
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 11, 17, 12);
const NOW = new Date(T0);
const ago = (ms: number) => new Date(T0 - ms);

/** A valid run.json (AC23C.3's corrupt one is in tests/monitor-corrupt-run.test.ts). */
const record = (lastSuccessAt: Date | null, runningSince: Date | null = null) => ({
  lastSuccessAt,
  runningSince,
  corruptAt: null,
});
const healthy: MonitorInput = {
  now: NOW,
  startedAt: ago(48 * HOUR),
  backup: record(ago(2 * HOUR)),
  maxBackupAgeMs: 26 * HOUR,
  workerFailedTours: 0,
  workerFailedToursLimit: 3,
  deadLetters: 0,
  cert: { status: "OK", checkedAt: ago(HOUR) },
  signatureTestRoot: false,
  subjectTagged: false,
};
const ids = (input: MonitorInput) => activeConditions(input).map((c) => c.id);

describe("activeConditions (AC22.6, B10)", () => {
  it("is empty on a healthy installation", () => {
    expect(ids(healthy)).toEqual([]);
  });

  it("raises a stale backup after 26 h, measured from start when no backup ever succeeded", () => {
    const at = (lastSuccessAt: Date | null) => ids({ ...healthy, backup: record(lastSuccessAt) });
    expect(at(ago(26 * HOUR))).toEqual([]);
    expect(at(ago(26 * HOUR + 1))).toEqual(["stale_backup"]);
    expect(at(null)).toEqual(["stale_backup"]);
    const fresh = { ...healthy, startedAt: ago(HOUR) };
    expect(ids({ ...fresh, backup: record(null) })).toEqual([]);
  });

  // Review D-b (B6): a last success more than a minute in the future is ignored; the clock then
  // runs from the monitor's start, as when no backup ever succeeded.
  it("ignores a last success more than a minute in the future", () => {
    const at = (lastSuccessAt: Date) => ids({ ...healthy, backup: record(lastSuccessAt) });
    expect(at(ago(-72 * HOUR))).toEqual(["stale_backup"]);
    expect(at(ago(-MIN - 1))).toEqual(["stale_backup"]);
    expect(at(ago(-MIN))).toEqual([]);
    const fresh = { ...healthy, startedAt: ago(HOUR) };
    expect(ids({ ...fresh, backup: record(ago(-72 * HOUR)) })).toEqual([]);
  });

  it("defers a stale backup while a run younger than 1 h is recorded (B6)", () => {
    const lastSuccessAt = ago(30 * HOUR);
    const at = (runningSince: Date) =>
      ids({ ...healthy, backup: record(lastSuccessAt, runningSince) });
    expect(at(ago(59 * MIN))).toEqual([]);
    expect(at(ago(61 * MIN))).toEqual(["stale_backup"]);
  });

  // AC23C.4 (#125): the running record passes the same one minute rule as the last success.
  it("does not defer for a run recorded more than a minute in the future", () => {
    const at = (runningSince: Date) =>
      ids({ ...healthy, backup: record(ago(30 * HOUR), runningSince) });
    expect(at(ago(-MIN))).toEqual([]);
    expect(at(ago(-MIN - 1))).toEqual(["stale_backup"]);
    expect(at(ago(-72 * HOUR))).toEqual(["stale_backup"]);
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

  // ADR-0016 §9: the pinned test root is expected only where the alert subject is tagged.
  it("raises signature_test_root when the test root is enabled on an untagged stack", () => {
    const sig = (signatureTestRoot: boolean, subjectTagged: boolean) =>
      ids({ ...healthy, signatureTestRoot, subjectTagged });
    expect(sig(true, false)).toEqual(["signature_test_root"]);
    expect(sig(true, true)).toEqual([]);
    expect(sig(false, false)).toEqual([]);
    expect(sig(false, true)).toEqual([]);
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

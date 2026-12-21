import nodemailer from "nodemailer";
import {
  activeConditions,
  type Condition,
  type ConditionId,
  nextProbeAt,
  planAlerts,
  shouldBeat,
  UNKNOWN,
  unknownConditions,
} from "../domain/monitor";
import { smtpTransportOptions } from "./email";
import type { AppEnv } from "./env";
import { log as defaultLog } from "./log";
import { describeError } from "./log-safe";
import {
  LOGGED,
  NOTIFIED,
  readBackup,
  readCert,
  readIds,
  startedAt,
  writeHealth,
  writeIds,
} from "./monitor-state";

/**
 * ADR-0015 §5: the monitor's shell. A tour reads `ops_state` (run.json, cert.json), the worker's
 * failed tour count and the dead letters, mails each new condition once (B9) and beats only when
 * the pure side says so (K3, AC22.7). The tour never opens SMTP itself; `probe` does, on its own
 * schedule (B7). Alerts carry a condition and a count; no address, path or URL is ever logged.
 */
export type MonitorDeps = {
  now: () => Date;
  /** `monitor_state`: the start record (written once), the notified and the logged conditions. */
  stateDir: string;
  /** `ops_state`, read only. */
  opsStateDir: string;
  alerts: Exclude<AppEnv["alerts"], null>;
  /** A secret (ADR-0015 §6): never logged, never mailed. */
  heartbeatUrl: string | undefined;
  maxBackupAgeMs: number;
  workerFailedToursLimit: number;
  probeEveryMs: number;
  workerFailedTours: () => number;
  deadLetters: () => Promise<number>;
  /** #124: `[tag]` after "SpendGate alert" in the subject; production has none. */
  subjectTag?: string;
  /** ADR-0016 §9: SIGNATURE_TEST_ROOT_FILE is set; alerts unless `subjectTag` is. */
  signatureTestRoot?: boolean;
  log?: typeof defaultLog;
};

export type TourReport = {
  failed: boolean;
  active: ConditionId[];
  sent: ConditionId[];
  beat: boolean;
};

const HEARTBEAT_TIMEOUT_MS = 10_000;

function alertText(c: Condition, now: Date): string {
  const count = c.count === undefined ? "" : `Count: ${c.count}\n`;
  return `Condition: ${c.id}\n${count}At: ${now.toISOString()}\nSee docs/RUNBOOK.md for how to close it.\n`;
}

export function createMonitor(deps: MonitorDeps) {
  const log = deps.log ?? defaultLog;
  const channel = deps.alerts === "disabled" ? null : deps.alerts;
  const transport = channel ? nodemailer.createTransport(smtpTransportOptions(channel.smtp)) : null;
  const tag = deps.subjectTag ? ` [${deps.subjectTag}]` : "";
  const probeState = {
    lastAttemptAt: null as Date | null,
    failures: 0,
    lastOkAt: null as Date | null,
  };
  const smtpOk = (now: Date) => {
    Object.assign(probeState, { lastAttemptAt: now, failures: 0, lastOkAt: now });
  };

  async function send(c: Condition, now: Date): Promise<boolean> {
    if (!channel || !transport) return false;
    try {
      await transport.sendMail({
        from: channel.smtp.from,
        to: channel.to,
        subject: `SpendGate alert${tag}: ${c.id}`,
        text: alertText(c, now),
      });
      smtpOk(now); // B7: a sent alert counts as a successful probe.
      return true;
    } catch (err) {
      log("error", "monitor alert failed", { condition: c.id, err: describeError(err) });
      return false;
    }
  }

  async function heartbeat(url: string): Promise<void> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(HEARTBEAT_TIMEOUT_MS) });
      await res.arrayBuffer();
      if (!res.ok) log("warn", "heartbeat refused", { status: res.status });
    } catch (err) {
      log("warn", "heartbeat failed", { err: describeError(err) });
    }
  }

  /**
   * Review decision 1: each condition input is read on its own. One that fails is logged by name
   * (AC20.2: class and code only, a state file or SQL error can quote a path or a row) and becomes
   * `unknown`, so the other conditions are still evaluated and mailed; the tour still counts as
   * failed and never beats.
   */
  async function readInput<T>(name: string, read: () => Promise<T>): Promise<T | typeof UNKNOWN> {
    try {
      return await read();
    } catch (err) {
      log("error", "monitor tour failed", { input: name, err: describeError(err) });
      return UNKNOWN;
    }
  }

  async function tour(): Promise<TourReport> {
    const now = deps.now();
    try {
      // The suppression sets are state, not inputs: without them a tour cannot know what was sent.
      const [notified, logged] = await Promise.all([
        readIds(deps.stateDir, NOTIFIED),
        readIds(deps.stateDir, LOGGED),
      ]);
      const input = {
        now,
        startedAt: await readInput("started", () => startedAt(deps.stateDir, now)),
        backup: await readInput("run", () => readBackup(deps.opsStateDir, now)),
        maxBackupAgeMs: deps.maxBackupAgeMs,
        workerFailedTours: deps.workerFailedTours(),
        workerFailedToursLimit: deps.workerFailedToursLimit,
        deadLetters: await readInput("dead_letters", () => deps.deadLetters()),
        cert: await readInput("cert", () => readCert(deps.opsStateDir)),
        signatureTestRoot: deps.signatureTestRoot === true,
        subjectTagged: Boolean(deps.subjectTag),
      };
      const active = activeConditions(input);
      const unknown = unknownConditions(input);
      const ids = active.map((c) => c.id);
      // The same rule as the e-mail: a condition is logged when it appears, forgotten when it clears.
      const fresh = planAlerts(active, logged, unknown);
      const raised = fresh.send.map((c) => c.id);
      if (raised.length > 0) log("warn", "monitor conditions", { active: raised.join(",") });
      const nextLogged = [...fresh.notified, ...raised];
      if (nextLogged.join() !== logged.join()) await writeIds(deps.stateDir, LOGGED, nextLogged);
      const plan = planAlerts(active, notified, unknown);
      const sent: ConditionId[] = [];
      for (const c of plan.send) if (await send(c, now)) sent.push(c.id);
      const next = [...plan.notified, ...sent];
      if (next.join() !== notified.join()) await writeIds(deps.stateDir, NOTIFIED, next);
      const failed = unknown.length > 0;
      const healthy = shouldBeat({
        now,
        active,
        tourFailed: failed,
        alerts: channel ? "configured" : "disabled",
        lastProbeOkAt: probeState.lastOkAt,
      });
      await writeHealth(deps.stateDir, now, healthy);
      const beat = healthy && deps.heartbeatUrl !== undefined;
      if (beat && deps.heartbeatUrl) await heartbeat(deps.heartbeatUrl);
      return { failed, active: ids, sent, beat };
    } catch (err) {
      log("error", "monitor tour failed", { err: describeError(err) });
      await writeHealth(deps.stateDir, now, false).catch(() => {});
      return { failed: true, active: [], sent: [], beat: false };
    }
  }

  /** B7: EHLO + STARTTLS + AUTH, no mail; retries 30 s apart, then backs off. */
  async function probeOnce(): Promise<void> {
    const now = deps.now();
    if (!transport || now.getTime() < nextProbeAt(probeState, deps.probeEveryMs)) return;
    try {
      await transport.verify();
      smtpOk(now);
    } catch (err) {
      Object.assign(probeState, { lastAttemptAt: now, failures: probeState.failures + 1 });
      log("warn", "alert smtp probe failed", { err: describeError(err) });
    }
  }

  /** Review decision 9: one probe at a time; a call while one is in flight joins it. */
  let probing: Promise<void> | null = null;
  function probe(): Promise<void> {
    probing ??= probeOnce().finally(() => {
      probing = null;
    });
    return probing;
  }

  return { tour, probe };
}

/** B7: retries come 30 s apart, so the probe timer is finer than the tour. */
const PROBE_TIMER_MS = 30_000;

/**
 * C8b: the probe runs before the first tour, so a restart does not cut the heartbeat for a whole
 * probe period (Healthchecks: 5 min + 30 min). Tours never overlap. Resolves after the first tour.
 */
export function startMonitor(
  m: ReturnType<typeof createMonitor>,
  opts: { intervalMs: number; every: (ms: number, fn: () => Promise<unknown>) => void },
): Promise<void> {
  let touring = false;
  const tour = async () => {
    if (touring) return;
    touring = true;
    await m.tour().finally(() => {
      touring = false;
    });
  };
  opts.every(opts.intervalMs, tour);
  opts.every(PROBE_TIMER_MS, () => m.probe());
  return m.probe().then(tour);
}

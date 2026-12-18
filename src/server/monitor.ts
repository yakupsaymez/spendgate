import { link, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { HEALTH_FILE } from "../db/ops-heartbeat";
import {
  activeConditions,
  type Condition,
  type ConditionId,
  type MonitorInput,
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
  log?: typeof defaultLog;
};

export type TourReport = {
  failed: boolean;
  active: ConditionId[];
  sent: ConditionId[];
  beat: boolean;
};

/** A state file that parses but does not hold what it must; it is reported, never replaced. */
class CorruptStateError extends Error {}

const START_FILE = "started.json";
const ALERTS_FILE = "alerts.json";
const HEARTBEAT_TIMEOUT_MS = 10_000;
const CONDITION_IDS: readonly ConditionId[] = [
  "stale_backup",
  "worker_failing",
  "dead_letters",
  "certificate",
];

async function readJson(path: string): Promise<unknown> {
  const raw = await readFile(path, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return null;
    throw err;
  });
  return raw === null ? null : JSON.parse(raw);
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : null;
}

function dateField(value: unknown, key: string, optional = false): Date | null {
  const raw = field(value, key);
  if (optional && (raw === null || raw === undefined)) return null;
  const at = typeof raw === "string" ? new Date(raw) : null;
  if (!at || Number.isNaN(at.getTime())) throw new CorruptStateError();
  return at;
}

const tmpPath = (dir: string, name: string) => join(dir, `.${name}.${process.pid}.tmp`);

/**
 * "C6 — sapma": the stale backup clock survives restarts. Written once (link fails on an
 * existing file), then only read; a corrupt record fails every tour until a person fixes it.
 */
async function startedAt(dir: string, now: Date): Promise<Date> {
  const path = join(dir, START_FILE);
  const record = await readJson(path);
  if (record !== null) return dateField(record, "startedAt") as Date;
  await mkdir(dir, { recursive: true });
  const tmp = tmpPath(dir, START_FILE);
  await writeFile(tmp, `${JSON.stringify({ startedAt: now.toISOString() })}\n`);
  try {
    await link(tmp, path);
  } finally {
    await unlink(tmp).catch(() => {});
  }
  return now;
}

/** A condition id set: mailed (`alerts.json`, B9) or logged (`logged.json`, C7 part 1). */
type IdSet = { file: string; key: string };
const NOTIFIED: IdSet = { file: ALERTS_FILE, key: "notified" };
/** Kept apart from NOTIFIED: a condition only logged is still mailed once a channel is set. */
const LOGGED: IdSet = { file: "logged.json", key: "logged" };

async function readIds(dir: string, set: IdSet): Promise<ConditionId[]> {
  const record = await readJson(join(dir, set.file));
  if (record === null) return [];
  const ids = field(record, set.key);
  if (!Array.isArray(ids) || !ids.every((id) => CONDITION_IDS.includes(id))) {
    throw new CorruptStateError();
  }
  return ids;
}

async function writeIds(dir: string, set: IdSet, ids: ConditionId[]): Promise<void> {
  const tmp = tmpPath(dir, set.file);
  await writeFile(tmp, `${JSON.stringify({ [set.key]: ids })}\n`);
  await rename(tmp, join(dir, set.file));
}

/**
 * C8b (AC22.7): this tour's beat decision for ops (`ops-heartbeat.ts`, read only, uid 999). Written
 * beside and renamed, so ops never reads half a record; 0644 so another uid can read it.
 */
async function writeHealth(dir: string, now: Date, beat: boolean): Promise<void> {
  const tmp = tmpPath(dir, HEALTH_FILE);
  await writeFile(tmp, `${JSON.stringify({ at: now.toISOString(), beat })}\n`, { mode: 0o644 });
  await rename(tmp, join(dir, HEALTH_FILE));
}

async function readBackup(dir: string): Promise<MonitorInput["backup"]> {
  const run = await readJson(join(dir, "run.json"));
  if (run === null) return { lastSuccessAt: null, runningSince: null };
  const running = field(run, "status") === "running";
  return {
    lastSuccessAt: dateField(run, "lastSuccessAt", true),
    runningSince: running ? dateField(run, "startedAt") : null,
  };
}

/** ADR-0015 §7, B17: "unconfigured" or no result yet is no condition. */
async function readCert(dir: string): Promise<MonitorInput["cert"]> {
  const cert = await readJson(join(dir, "cert.json"));
  const status = field(cert, "status");
  if (status !== "OK" && status !== "WARN" && status !== "FAIL") return null;
  return { status, checkedAt: dateField(cert, "checkedAt") as Date };
}

function alertText(c: Condition, now: Date): string {
  const count = c.count === undefined ? "" : `Count: ${c.count}\n`;
  return `Condition: ${c.id}\n${count}At: ${now.toISOString()}\nSee docs/RUNBOOK.md for how to close it.\n`;
}

export function createMonitor(deps: MonitorDeps) {
  const log = deps.log ?? defaultLog;
  const channel = deps.alerts === "disabled" ? null : deps.alerts;
  const transport = channel ? nodemailer.createTransport(smtpTransportOptions(channel.smtp)) : null;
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
        subject: `SpendGate alert: ${c.id}`,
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
        backup: await readInput("run", () => readBackup(deps.opsStateDir)),
        maxBackupAgeMs: deps.maxBackupAgeMs,
        workerFailedTours: deps.workerFailedTours(),
        workerFailedToursLimit: deps.workerFailedToursLimit,
        deadLetters: await readInput("dead_letters", () => deps.deadLetters()),
        cert: await readInput("cert", () => readCert(deps.opsStateDir)),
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

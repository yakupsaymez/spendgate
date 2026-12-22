import { rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDue } from "../domain/backup-policy";
import { mayRunOnCorrupt } from "../domain/run-state";
import { cleanOrphanFiles, markExpiredFiles } from "../server/file-retention";
import { log as defaultLog } from "../server/log";
import { describeError } from "../server/log-safe";
import { takeBackup } from "./backup-snapshot";
import { createDb } from "./client";
import { devGuard, retentionConfig } from "./file-retention";
import { encryptBackup, type OffsiteStore, s3Store, uploadBackup } from "./offsite";
import { certTour } from "./ops-cert";
import { type Config, type Env, parseConfig } from "./ops-config";
import { opsHeartbeat } from "./ops-heartbeat";
import { addBuildInfo, finishLocal, removePartialCiphers, verifyBackup } from "./ops-local";
import { acquireOpsLock } from "./ops-lock";
import {
  afterCorruption,
  NEVER_RAN,
  type RunReason,
  type RunState,
  readRunState,
  settleRunState,
  toDate,
  writeRunState,
} from "./ops-state";

/**
 * ADR-0015 §3, §4, §7, §8: the `ops` service. Every 60 s a tour checks the certificate when an
 * hour has passed and asks `isDue`; a due run takes the snapshot backup, adds build-info.json and
 * SHA256SUMS, verifies them, encrypts and uploads (unless BACKUP_OFFSITE=disabled), prunes local
 * plain backups, marks expired files, dry-runs clean and writes `run.json`. Only a complete,
 * verified backup is uploaded; retention runs only after backup and upload succeeded. Secrets are
 * never logged: only variable names.
 */
const TIME_ZONE = "Europe/Istanbul";
const TOUR_MS = 60_000;

type Log = typeof defaultLog;
export type OpsDeps = { now: () => Date; log?: Log; store?: OffsiteStore };
/** AC23C.3: when this process last started a run because run.json was corrupt. */
type CorruptMemory = { lastRunAt: Date | null };

const stateDir = (env: Env): string => env.OPS_STATE_DIR || "var/ops";

const stampOf = (now: Date) => now.toISOString().replace(/[-:]|\.\d{3}/g, "");
const errField = (err: unknown) => ({ err: describeError(err) });

/** ADR-0015 §8: mark --apply, then a dry clean whose counts go to one JSON line only. */
async function retention(cfg: Config, now: Date, log: Log, step: (s: string) => void) {
  const { db, close } = createDb(cfg.DATABASE_URL);
  try {
    const rc = retentionConfig(process.env);
    step("mark");
    try {
      const refused = await devGuard(cfg.DATABASE_URL, cfg.FILE_STORAGE_DIR);
      if (refused) log("warn", "ops.mark_refused", { reason: "dev data" });
      else await markExpiredFiles(db, { now, days: rc.days, apply: true });
    } catch (err) {
      log("error", "ops.mark_failed", { err: describeError(err) });
    }
    step("clean");
    const lock = await acquireOpsLock(cfg.DATABASE_URL, { waitMs: 0 });
    if (!lock) return log("warn", "ops.retention", { clean: "busy" });
    const r = await cleanOrphanFiles(db, {
      root: cfg.FILE_STORAGE_DIR,
      now,
      graceHours: rc.graceHours,
      apply: false,
    }).finally(lock.release);
    log("info", "ops.retention", {
      files: r.files,
      referenced: r.referenced,
      young: r.young,
      orphans: r.orphans.length,
    });
  } catch (err) {
    log("error", "ops.retention_failed", { err: describeError(err) });
  } finally {
    await close();
  }
}

/**
 * One run. A failure of any backup step fails the run; it is recorded, never thrown. `prev` is the
 * record the tour read; `onRecorded` runs once the running record is on disk, before any backup.
 */
export async function runOnce(
  env: Env,
  deps: OpsDeps,
  prev: RunState = NEVER_RAN,
  onRecorded: () => void = () => {},
): Promise<RunState> {
  const log = deps.log ?? defaultLog;
  const dir = stateDir(env);
  const parsed = parseConfig(env);
  if (!parsed.ok) throw new Error(`ops: invalid configuration: ${parsed.names.join(",")}`);
  const { cfg } = parsed;
  const now = deps.now();
  const stamp = stampOf(now);
  const offsite = cfg.BACKUP_OFFSITE === "enabled" ? "configured" : "disabled";
  const base = {
    lastSuccessAt: prev.lastSuccessAt ?? null,
    lastAttemptAt: now.toISOString(),
    ...(prev.corruptAt ? { corruptAt: prev.corruptAt } : {}),
    stamp,
  };
  const state: RunState = { ...base, status: "running", startedAt: now.toISOString(), offsite };
  await writeRunState(dir, state);
  onRecorded();
  const step = (name: string) => log("info", "ops.step", { step: name, stamp });
  const fail = (reason: RunReason, err?: unknown) => {
    log("error", "ops.run_failed", { reason, err: err ? describeError(err) : undefined });
    Object.assign(state, { status: "failed", reason });
  };

  const out = join(cfg.BACKUP_OUT_DIR, stamp);
  const cipher = join(cfg.BACKUP_OUT_DIR, `.${stamp}.tar.age`);
  try {
    step("backup");
    const b = await takeBackup({
      url: cfg.DATABASE_URL,
      storageRoot: cfg.FILE_STORAGE_DIR,
      outDir: out,
      lockWaitMs: cfg.BACKUP_LOCK_WAIT_SEC * 1_000,
    });
    if (b.status === "locked") fail("lock_timeout");
    else if (b.status === "incomplete") fail("incomplete");
    else {
      step("build-info");
      await addBuildInfo(out);
      step("verify");
      await verifyBackup(out);
    }
  } catch (err) {
    fail("backup_failed", err);
  }
  if (state.status === "running" && cfg.BACKUP_OFFSITE === "enabled") {
    try {
      step("encrypt");
      await encryptBackup(out, cfg.s3.BACKUP_AGE_RECIPIENT, cipher);
      step("upload");
      const store = deps.store ?? s3Store(s3Config(cfg));
      const rec = await uploadBackup({
        store,
        file: cipher,
        stamp,
        backupsDir: cfg.BACKUP_OUT_DIR,
        bucket: cfg.s3.BACKUP_S3_BUCKET,
        key: cfg.BACKUP_S3_OBJECT_KEY,
      });
      state.versionId = rec.versionId;
    } catch (err) {
      fail("upload_failed", err);
    } finally {
      await rm(cipher, { force: true });
    }
  }
  if (state.status === "running") {
    Object.assign(state, { status: "ok", lastSuccessAt: now.toISOString() });
  }
  step("prune");
  await finishLocal({
    outRoot: cfg.BACKUP_OUT_DIR,
    keep: cfg.BACKUP_LOCAL_KEEP,
    stamp,
    result: { status: state.status === "ok" ? "ok" : "failed", offsite },
    log,
  });
  if (state.status === "ok") await retention(cfg, now, log, step);
  state.finishedAt = deps.now().toISOString();
  await writeRunState(dir, state);
  log(state.status === "ok" ? "info" : "error", "ops.run", {
    status: state.status,
    reason: state.reason,
  });
  // AC23C.3: while corruptAt is recorded the condition is open, whatever an older health.json says.
  const runOk = state.status === "ok" && !state.corruptAt;
  const beat = { runOk, url: cfg.HEARTBEAT_URL, now: deps.now(), log };
  await opsHeartbeat({ ...beat, monitorDir: cfg.MONITOR_STATE_DIR });
  return state;
}

const s3Config = (cfg: Config) => ({
  endpoint: cfg.s3.BACKUP_S3_ENDPOINT,
  region: cfg.s3.BACKUP_S3_REGION,
  bucket: cfg.s3.BACKUP_S3_BUCKET,
  accessKeyId: cfg.s3.BACKUP_S3_ACCESS_KEY_ID,
  secretAccessKey: cfg.s3.BACKUP_S3_SECRET_ACCESS_KEY,
});

/**
 * One 60 s tour (B6): the hourly certificate check (ADR-0015 §7), then the backup run only when
 * `isDue`, else null. A corrupt run.json is due at once, at most hourly per process (AC23C.3).
 */
export async function tick(
  env: Env,
  deps: OpsDeps,
  memory: CorruptMemory = { lastRunAt: null },
): Promise<RunState | null> {
  const log = deps.log ?? defaultLog;
  const dir = stateDir(env);
  const parsed = parseConfig(env);
  if (!parsed.ok) return null;
  await certTour(parsed.cfg, dir, deps.now(), log);
  const read = await readRunState(dir);
  const now = deps.now();
  if (!read.ok) {
    if (!mayRunOnCorrupt(memory.lastRunAt, now)) return null;
    log("error", "ops.state_corrupt", { reason: read.reason });
    return runOnce(env, deps, afterCorruption(now), () => {
      memory.lastRunAt = now;
    });
  }
  const prev = await settleRunState(dir, read.state, now);
  const due = isDue({
    now,
    lastSuccessAt: toDate(prev.lastSuccessAt),
    lastAttemptAt: toDate(prev.lastAttemptAt),
    dailyAt: parsed.cfg.BACKUP_DAILY_AT,
    timeZone: TIME_ZONE,
  });
  return due ? runOnce(env, deps, prev) : null;
}

/** E3: a configuration error on record; a corrupt file gets `corruptAt` here too. */
async function recordConfigError(dir: string, missing: string[], now: Date, log: Log) {
  const read = await readRunState(dir);
  if (!read.ok) log("error", "ops.state_corrupt", { reason: read.reason });
  const prev = read.ok ? read.state : afterCorruption(now);
  await writeRunState(dir, { ...prev, status: "config_error", missing });
}

type MainDeps = OpsDeps & { sleep?: (ms: number) => Promise<void>; signal?: AbortSignal };

/** E3: a configuration error is logged once and recorded; the process waits, it never exits. */
export async function opsMain(env: Env, deps: MainDeps): Promise<void> {
  const log = deps.log ?? defaultLog;
  const sleep = deps.sleep ?? ((ms: number) => delay(ms, undefined, { signal: deps.signal }));
  const parsed = parseConfig(env);
  const tourFailed = (err: unknown) => log("error", "ops.tour", errField(err));
  const memory: CorruptMemory = { lastRunAt: null };
  if (!parsed.ok) {
    log("error", "ops.config_error", { missing: parsed.names.join(",") });
    await recordConfigError(stateDir(env), parsed.names, deps.now(), log).catch(tourFailed);
  } else {
    log("info", "ops.start", { offsite: parsed.cfg.BACKUP_OFFSITE });
    const partial = await removePartialCiphers(parsed.cfg.BACKUP_OUT_DIR);
    if (partial.length > 0) log("warn", "ops.partial_removed", { files: partial.length });
  }
  while (!deps.signal?.aborted) {
    if (parsed.ok) await tick(env, deps, memory).catch(tourFailed);
    await sleep(TOUR_MS).catch(() => {});
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctl = new AbortController();
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => ctl.abort());
  await opsMain(process.env, { now: () => new Date(), signal: ctl.signal });
}

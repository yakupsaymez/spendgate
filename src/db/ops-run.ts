import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { isDue } from "../domain/backup-policy";
import { checkCertificate } from "../server/cert-check";
import { cleanOrphanFiles, markExpiredFiles } from "../server/file-retention";
import { log as defaultLog } from "../server/log";
import { describeError } from "../server/log-safe";
import { takeBackup } from "./backup-snapshot";
import { createDb } from "./client";
import { devGuard, retentionConfig } from "./file-retention";
import { encryptBackup, type OffsiteStore, s3Store, uploadBackup } from "./offsite";
import { opsHeartbeat } from "./ops-heartbeat";
import { addBuildInfo, pruneLocal, verifyBackup } from "./ops-local";
import { acquireOpsLock } from "./ops-lock";

/**
 * ADR-0015 §3, §4, §8: the `ops` service. Every 60 s a tour asks `isDue`; a due run takes the
 * snapshot backup, adds build-info.json and SHA256SUMS, verifies them, encrypts and uploads (unless
 * BACKUP_OFFSITE=disabled), prunes local plain backups, marks expired files, dry-runs clean, checks
 * the certificate and writes `run.json`. Only a complete, verified backup is uploaded; retention
 * runs only after backup and upload succeeded. Secrets are never logged: only variable names.
 */
const TIME_ZONE = "Europe/Istanbul";
const TOUR_MS = 60_000;
const S3_NAMES = [
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_REGION",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "BACKUP_AGE_RECIPIENT",
] as const;

const HHMM = /^\d{2}:\d{2}$/;
const blankIsUnset = (v: unknown) => (v === "" ? undefined : v);
const req = z.preprocess(blankIsUnset, z.string());
const int = (min: number, max: number, fallback: number) =>
  z.preprocess(blankIsUnset, z.coerce.number().int().min(min).max(max).default(fallback));
const schema = z.object({
  DATABASE_URL: req,
  FILE_STORAGE_DIR: req,
  BACKUP_OUT_DIR: req,
  BACKUP_DAILY_AT: z.preprocess(blankIsUnset, z.string().regex(HHMM).default("03:00")),
  BACKUP_LOCAL_KEEP: int(0, 365, 7),
  BACKUP_LOCK_WAIT_SEC: int(0, 86_400, 600),
  BACKUP_OFFSITE: z.preprocess(blankIsUnset, z.enum(["enabled", "disabled"]).default("enabled")),
  CERT_CHECK_URL: z.preprocess(blankIsUnset, z.string().optional()),
  CERT_CHECK_CA: z.preprocess(blankIsUnset, z.string().default("var/tls/root.crt")),
  CERT_CHECK_ADDRESS: z.preprocess(blankIsUnset, z.string().optional()),
  // AC22.7 (C8b): a secret; an invalid value is a configuration error reported by name only.
  HEARTBEAT_URL: z.preprocess(blankIsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MONITOR_STATE_DIR: z.preprocess(blankIsUnset, z.string().default("var/monitor")),
});
type Env = Record<string, string | undefined>;
type Config = z.infer<typeof schema> & { s3: Record<(typeof S3_NAMES)[number], string> };

/** Names only, never values: the missing or invalid variables, or the config. */
function parseConfig(env: Env): { ok: true; cfg: Config } | { ok: false; names: string[] } {
  const parsed = schema.safeParse(env);
  const names = parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0]));
  const offsite = (blankIsUnset(env.BACKUP_OFFSITE) ?? "enabled") === "enabled";
  if (offsite) names.push(...S3_NAMES.filter((n) => !blankIsUnset(env[n])));
  if (offsite && env.BACKUP_AGE_RECIPIENT && !env.BACKUP_AGE_RECIPIENT.startsWith("age1")) {
    names.push("BACKUP_AGE_RECIPIENT");
  }
  if (!parsed.success || names.length > 0) return { ok: false, names: [...new Set(names)] };
  const s3 = Object.fromEntries(S3_NAMES.map((n) => [n, env[n] ?? ""])) as Config["s3"];
  return { ok: true, cfg: { ...parsed.data, s3 } };
}

type Log = typeof defaultLog;
export type OpsDeps = { now: () => Date; log?: Log; store?: OffsiteStore };
type Reason = "lock_timeout" | "incomplete" | "backup_failed" | "upload_failed";
type RunState = {
  status: "running" | "ok" | "failed" | "config_error";
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  stamp?: string;
  startedAt?: string;
  finishedAt?: string;
  offsite?: "configured" | "disabled";
  reason?: Reason;
  versionId?: string;
  missing?: string[];
};

const NEVER_RAN: RunState = { status: "ok", lastSuccessAt: null, lastAttemptAt: null };
const stateDir = (env: Env): string => env.OPS_STATE_DIR || "var/ops";
async function readState(dir: string): Promise<RunState> {
  const raw = await readFile(join(dir, "run.json"), "utf8").catch(() => null);
  return raw ? (JSON.parse(raw) as RunState) : { ...NEVER_RAN };
}
/** Written whole and renamed, so a reader never sees half a file. */
async function writeJson(dir: string, name: string, value: unknown): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `.${name}.tmp`), `${JSON.stringify(value, null, 2)}\n`);
  await rename(join(dir, `.${name}.tmp`), join(dir, name));
}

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

/** ADR-0015 §7, B17: the result goes to cert.json; no URL means "unconfigured". */
async function certCheck(cfg: Config, dir: string, now: Date): Promise<void> {
  let result: Record<string, unknown> = { status: "unconfigured" };
  if (cfg.CERT_CHECK_URL) {
    result = await checkCertificate({
      url: cfg.CERT_CHECK_URL,
      ca: cfg.CERT_CHECK_CA,
      address: cfg.CERT_CHECK_ADDRESS,
      now,
    }).catch((err: unknown) => ({ status: "FAIL", error: describeError(err) }));
  }
  await writeJson(dir, "cert.json", { checkedAt: now.toISOString(), ...result });
}

/** One run. A failure of any backup step fails the run; it is recorded, never thrown. */
export async function runOnce(env: Env, deps: OpsDeps): Promise<RunState> {
  const log = deps.log ?? defaultLog;
  const dir = stateDir(env);
  const parsed = parseConfig(env);
  if (!parsed.ok) throw new Error(`ops: invalid configuration: ${parsed.names.join(",")}`);
  const { cfg } = parsed;
  const prev = await readState(dir);
  const now = deps.now();
  const stamp = stampOf(now);
  const offsite = cfg.BACKUP_OFFSITE === "enabled" ? "configured" : "disabled";
  const base = { lastSuccessAt: prev.lastSuccessAt, lastAttemptAt: now.toISOString(), stamp };
  const state: RunState = { ...base, status: "running", startedAt: now.toISOString(), offsite };
  await writeJson(dir, "run.json", state);
  const step = (name: string) => log("info", "ops.step", { step: name, stamp });
  const fail = (reason: Reason, err?: unknown) => {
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
    step("prune");
    const pruned = await pruneLocal(cfg.BACKUP_OUT_DIR, cfg.BACKUP_LOCAL_KEEP).catch((err) => {
      log("error", "ops.prune_failed", { err: describeError(err) });
      return [];
    });
    if (pruned.length > 0) log("info", "ops.pruned", { stamps: pruned.join(",") });
    await retention(cfg, now, log, step);
  }
  step("cert");
  await certCheck(cfg, dir, now).catch((e) => log("error", "ops.cert_failed", errField(e)));
  state.finishedAt = deps.now().toISOString();
  await writeJson(dir, "run.json", state);
  log(state.status === "ok" ? "info" : "error", "ops.run", {
    status: state.status,
    reason: state.reason,
  });
  const beat = { runOk: state.status === "ok", url: cfg.HEARTBEAT_URL, now: deps.now(), log };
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

/** One 60 s tour (B6): runs only when `isDue`, else returns null. */
export async function tick(env: Env, deps: OpsDeps): Promise<RunState | null> {
  const parsed = parseConfig(env);
  if (!parsed.ok) return null;
  const prev = await readState(stateDir(env));
  const at = (s: string | null) => (s ? new Date(s) : null);
  const due = isDue({
    now: deps.now(),
    lastSuccessAt: at(prev.lastSuccessAt),
    lastAttemptAt: at(prev.lastAttemptAt),
    dailyAt: parsed.cfg.BACKUP_DAILY_AT,
    timeZone: TIME_ZONE,
  });
  return due ? runOnce(env, deps) : null;
}

type MainDeps = OpsDeps & { sleep?: (ms: number) => Promise<void>; signal?: AbortSignal };

/** E3: a configuration error is logged once and recorded; the process waits, it never exits. */
export async function opsMain(env: Env, deps: MainDeps): Promise<void> {
  const log = deps.log ?? defaultLog;
  const sleep = deps.sleep ?? ((ms: number) => delay(ms, undefined, { signal: deps.signal }));
  const parsed = parseConfig(env);
  if (!parsed.ok) {
    log("error", "ops.config_error", { missing: parsed.names.join(",") });
    const prev = await readState(stateDir(env));
    await writeJson(stateDir(env), "run.json", {
      ...prev,
      status: "config_error",
      missing: parsed.names,
    });
  } else {
    log("info", "ops.start", { offsite: parsed.cfg.BACKUP_OFFSITE });
  }
  while (!deps.signal?.aborted) {
    if (parsed.ok) await tick(env, deps).catch((e) => log("error", "ops.tour", errField(e)));
    await sleep(TOUR_MS).catch(() => {});
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctl = new AbortController();
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => ctl.abort());
  await opsMain(process.env, { now: () => new Date(), signal: ctl.signal });
}

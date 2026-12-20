import { link, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HEALTH_FILE } from "../db/ops-heartbeat";
import type { ConditionId, MonitorInput } from "../domain/monitor";

/**
 * ADR-0015 §5: the monitor's state files (`monitor_state`) and its reads of `ops_state`. Split out
 * of monitor.ts (350-line cap, D3b); the tour itself stays there.
 */

/** A state file that parses but does not hold what it must; it is reported, never replaced. */
class CorruptStateError extends Error {}

const START_FILE = "started.json";
const ALERTS_FILE = "alerts.json";
const CONDITION_IDS: readonly ConditionId[] = [
  "stale_backup",
  "worker_failing",
  "dead_letters",
  "certificate",
  "signature_test_root",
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
export async function startedAt(dir: string, now: Date): Promise<Date> {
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
export const NOTIFIED: IdSet = { file: ALERTS_FILE, key: "notified" };
/** Kept apart from NOTIFIED: a condition only logged is still mailed once a channel is set. */
export const LOGGED: IdSet = { file: "logged.json", key: "logged" };

export async function readIds(dir: string, set: IdSet): Promise<ConditionId[]> {
  const record = await readJson(join(dir, set.file));
  if (record === null) return [];
  const ids = field(record, set.key);
  if (!Array.isArray(ids) || !ids.every((id) => CONDITION_IDS.includes(id))) {
    throw new CorruptStateError();
  }
  return ids;
}

export async function writeIds(dir: string, set: IdSet, ids: ConditionId[]): Promise<void> {
  const tmp = tmpPath(dir, set.file);
  await writeFile(tmp, `${JSON.stringify({ [set.key]: ids })}\n`);
  await rename(tmp, join(dir, set.file));
}

/**
 * C8b (AC22.7): this tour's beat decision for ops (`ops-heartbeat.ts`, read only, uid 999). Written
 * beside and renamed, so ops never reads half a record; 0644 so another uid can read it.
 */
export async function writeHealth(dir: string, now: Date, beat: boolean): Promise<void> {
  const tmp = tmpPath(dir, HEALTH_FILE);
  await writeFile(tmp, `${JSON.stringify({ at: now.toISOString(), beat })}\n`, { mode: 0o644 });
  await rename(tmp, join(dir, HEALTH_FILE));
}

export async function readBackup(dir: string): Promise<MonitorInput["backup"]> {
  const run = await readJson(join(dir, "run.json"));
  if (run === null) return { lastSuccessAt: null, runningSince: null };
  const running = field(run, "status") === "running";
  return {
    lastSuccessAt: dateField(run, "lastSuccessAt", true),
    runningSince: running ? dateField(run, "startedAt") : null,
  };
}

/** ADR-0015 §7, B17: "unconfigured" or no result yet is no condition. */
export async function readCert(dir: string): Promise<MonitorInput["cert"]> {
  const cert = await readJson(join(dir, "cert.json"));
  const status = field(cert, "status");
  if (status !== "OK" && status !== "WARN" && status !== "FAIL") return null;
  return { status, checkedAt: dateField(cert, "checkedAt") as Date };
}

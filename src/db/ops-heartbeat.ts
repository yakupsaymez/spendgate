import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { FUTURE_TOLERANCE_MS } from "../domain/backup-policy";
import type { log as defaultLog } from "../server/log";
import { describeError } from "../server/log-safe";

/**
 * AC22.7, ADR-0015 §5 (C8b): after a successful run ops beats once, but only when the monitor's
 * last tour said it would beat (K3: no active condition; the alert SMTP reachable) and that tour is
 * at most 15 minutes old. The monitor writes the record (`health.json`) every tour; ops mounts it
 * read only. HEARTBEAT_URL is a secret: it is never logged, only the decision is.
 */
export const HEALTH_FILE = "health.json";
const FRESH_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;

const recordSchema = z.object({ at: z.iso.datetime(), beat: z.boolean() });
type RecordState = "healthy" | "unhealthy" | "stale" | "corrupt" | "missing" | "unreadable";

async function readRecord(dir: string, now: Date): Promise<RecordState> {
  let raw: string;
  try {
    raw = await readFile(join(dir, HEALTH_FILE), "utf8");
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable";
  }
  let rec: z.infer<typeof recordSchema>;
  try {
    rec = recordSchema.parse(JSON.parse(raw));
  } catch {
    return "corrupt";
  }
  // A record from the future (a clock step back) is not trusted to be fresh (B6).
  const age = now.getTime() - Date.parse(rec.at);
  if (age > FRESH_MS || age < -FUTURE_TOLERANCE_MS) return "stale";
  return rec.beat ? "healthy" : "unhealthy";
}

type Log = typeof defaultLog;

export async function opsHeartbeat(opts: {
  runOk: boolean;
  monitorDir: string;
  url: string | undefined;
  now: Date;
  log: Log;
}): Promise<void> {
  const record = await readRecord(opts.monitorDir, opts.now);
  const send = opts.runOk && record === "healthy" && opts.url !== undefined;
  opts.log("info", "ops.heartbeat", { record, sent: send });
  if (!send || !opts.url) return;
  try {
    const res = await fetch(opts.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.body?.cancel();
    if (!res.ok) opts.log("warn", "ops.heartbeat_refused", { status: res.status });
  } catch (err) {
    opts.log("warn", "ops.heartbeat_failed", { err: describeError(err) });
  }
}

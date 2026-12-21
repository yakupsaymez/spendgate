import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type CorruptReason, type OpsRunState, parseOpsRunState } from "../contracts/ops-run-state";
import { settleCorruptAt } from "../domain/run-state";
import { writeJson } from "./ops-local";

/** AC23C.3: ops' own reads and writes of `run.json`. */
const RUN_FILE = "run.json";

export type RunReason = "lock_timeout" | "incomplete" | "backup_failed" | "upload_failed";
export type RunState = {
  status: OpsRunState["status"];
  lastSuccessAt?: string | null;
  lastAttemptAt?: string | null;
  corruptAt?: string | null;
  stamp?: string;
  startedAt?: string | null;
  finishedAt?: string;
  offsite?: "configured" | "disabled";
  reason?: RunReason;
  versionId?: string;
  missing?: string[];
};

export const NEVER_RAN: RunState = { status: "ok", lastSuccessAt: null, lastAttemptAt: null };

export const toDate = (s: string | null | undefined): Date | null => (s ? new Date(s) : null);

/** Written before the run starts and again when it ends. */
export const writeRunState = (dir: string, state: RunState): Promise<void> =>
  writeJson(dir, RUN_FILE, state);

/**
 * No file: ops never ran. Any other read error counts as corrupt here, or the backup would either
 * stop or silently start over.
 */
export async function readRunState(
  dir: string,
): Promise<{ ok: true; state: RunState } | { ok: false; reason: CorruptReason }> {
  let raw: string;
  try {
    raw = await readFile(join(dir, RUN_FILE), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { ok: true, state: NEVER_RAN };
    return { ok: false, reason: "unreadable" };
  }
  const parsed = parseOpsRunState(raw);
  return parsed.ok ? { ok: true, state: parsed.state as RunState } : parsed;
}

/** What replaces a corrupt record: its last success is dropped, so only a later one counts. */
export const afterCorruption = (now: Date): RunState => ({
  ...NEVER_RAN,
  corruptAt: now.toISOString(),
});

/** Pulls back or removes `corruptAt` when it is time; the other fields stay as they are. */
export async function settleRunState(dir: string, state: RunState, now: Date): Promise<RunState> {
  const before = toDate(state.corruptAt);
  const after = settleCorruptAt({
    corruptAt: before,
    lastSuccessAt: toDate(state.lastSuccessAt),
    now,
  });
  if (before?.getTime() === after?.getTime()) return state;
  const { corruptAt: _, ...rest } = state;
  const settled = after ? { ...rest, corruptAt: after.toISOString() } : rest;
  await writeRunState(dir, settled);
  return settled;
}

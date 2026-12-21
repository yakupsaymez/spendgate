/**
 * ADR-0015 §5: the monitor's decisions (AC22.6, AC22.7). Pure: every time is passed in, the shell
 * reads the inputs and sends. Alerts carry the condition and a count only.
 */
import { trustedPast } from "./backup-policy";
import { corruptionOpen } from "./run-state";

const MIN = 60_000;
const HOUR = 60 * MIN;

/** B6: a recorded run younger than this defers the stale backup condition. */
const RUNNING_GRACE_MS = HOUR;
/** B10: an older certificate result is not evaluated (a dead ops already shows as stale backup). */
const CERT_RESULT_MAX_AGE_MS = 48 * HOUR;
/** B7: a successful probe or sent alert keeps the alert SMTP "reachable" this long. */
const SMTP_REACHABLE_MS = 2 * HOUR;
/** B7: after a failed probe, 3 attempts 30 s apart, then these waits; the last one repeats. */
const RETRY_MS = 30_000;
const BACKOFF_MS = [5 * MIN, 10 * MIN, 20 * MIN, 60 * MIN];
const QUICK_RETRIES = 3;

export type ConditionId =
  | "stale_backup"
  | "worker_failing"
  | "dead_letters"
  | "certificate"
  | "signature_test_root";
export type Condition = { id: ConditionId; count?: number };

/** Review decision 1: an input the shell could not read; only its own condition goes unevaluated. */
export const UNKNOWN = "unknown";
type Known<T> = T | typeof UNKNOWN;

export type MonitorInput = {
  now: Date;
  /** When this monitor started; the stale backup clock starts here if no backup ever succeeded. */
  startedAt: Known<Date>;
  /** `corruptAt` (AC23C.3): when ops, or this tour, found run.json corrupt. */
  backup: Known<{ lastSuccessAt: Date | null; runningSince: Date | null; corruptAt: Date | null }>;
  maxBackupAgeMs: number;
  workerFailedTours: number;
  workerFailedToursLimit: number;
  /** ADR-0011 §1 dead letters (usable token, document RESERVED). */
  deadLetters: Known<number>;
  cert: Known<{ status: "OK" | "WARN" | "FAIL"; checkedAt: Date } | null>;
  /** ADR-0016 §9: SIGNATURE_TEST_ROOT_FILE is set (the start already checked its digest). */
  signatureTestRoot: boolean;
  /** #124: ALERT_SUBJECT_TAG is set, i.e. the live check, where the test root is expected. */
  subjectTagged: boolean;
};

const ageMs = (now: Date, at: Date) => now.getTime() - at.getTime();

/** The conditions that could not be evaluated this tour: neither raised nor cleared. */
export function unknownConditions(input: MonitorInput): ConditionId[] {
  const out: ConditionId[] = [];
  if (input.startedAt === UNKNOWN || input.backup === UNKNOWN) out.push("stale_backup");
  if (input.deadLetters === UNKNOWN) out.push("dead_letters");
  if (input.cert === UNKNOWN) out.push("certificate");
  return out;
}

/**
 * The four closed conditions of AC22.6 and ADR-0016 §9's test root, in a fixed order; an unknown
 * input raises nothing.
 */
export function activeConditions(input: MonitorInput): Condition[] {
  const out: Condition[] = [];
  const { now, backup, startedAt } = input;
  if (backup !== UNKNOWN && startedAt !== UNKNOWN) {
    // Review D-b (B6): a last success more than a minute in the future is not trusted.
    const since = trustedPast(backup.lastSuccessAt, now) ?? startedAt;
    // AC23C.4: the same rule for a running record, else a clock step back defers it for too long.
    const runningSince = trustedPast(backup.runningSince, now);
    const running = runningSince !== null && ageMs(now, runningSince) < RUNNING_GRACE_MS;
    const stale = ageMs(now, since) > input.maxBackupAgeMs && !running;
    // AC23C.3: a corrupt record does not wait for the age limit, and a run does not defer it.
    if (stale || corruptionOpen({ ...backup, now })) out.push({ id: "stale_backup" });
  }
  if (input.workerFailedTours >= input.workerFailedToursLimit)
    out.push({ id: "worker_failing", count: input.workerFailedTours });
  const dead = input.deadLetters;
  if (dead !== UNKNOWN && dead > 0) out.push({ id: "dead_letters", count: dead });
  const cert = input.cert;
  if (
    cert !== UNKNOWN &&
    cert &&
    cert.status !== "OK" &&
    ageMs(now, cert.checkedAt) <= CERT_RESULT_MAX_AGE_MS
  )
    out.push({ id: "certificate" });
  if (input.signatureTestRoot && !input.subjectTagged) out.push({ id: "signature_test_root" });
  return out;
}

/**
 * B9: `notified` holds the ids already e-mailed. A cleared condition leaves it (its return is a new
 * e-mail); a new one is sent, and the caller adds its id only after the send succeeded. An
 * `unknown` condition (review decision 1) keeps its id: it was not seen to clear.
 */
export function planAlerts(
  active: Condition[],
  notified: ConditionId[],
  unknown: readonly ConditionId[] = [],
): { send: Condition[]; notified: ConditionId[] } {
  const ids = new Set([...active.map((c) => c.id), ...unknown]);
  return {
    send: active.filter((c) => !notified.includes(c.id)),
    notified: notified.filter((id) => ids.has(id)),
  };
}

export const smtpReachable = (lastOkAt: Date | null, now: Date): boolean =>
  lastOkAt !== null && ageMs(now, lastOkAt) <= SMTP_REACHABLE_MS;

/** K3, AC22.7: the heartbeat says "nothing is wrong and an alert could reach you". */
export function shouldBeat(input: {
  now: Date;
  active: Condition[];
  tourFailed: boolean;
  alerts: "configured" | "disabled";
  lastProbeOkAt: Date | null;
}): boolean {
  if (input.tourFailed || input.active.length > 0) return false;
  return input.alerts === "disabled" || smtpReachable(input.lastProbeOkAt, input.now);
}

/** B7: epoch ms when the next alert SMTP probe is due; `failures` counts consecutive failures. */
export function nextProbeAt(
  state: { lastAttemptAt: Date | null; failures: number },
  probeEveryMs: number,
): number {
  if (state.lastAttemptAt === null) return 0;
  const last = state.lastAttemptAt.getTime();
  const { failures } = state;
  if (failures === 0) return last + probeEveryMs;
  if (failures < QUICK_RETRIES) return last + RETRY_MS;
  const step = Math.min(failures - QUICK_RETRIES, BACKOFF_MS.length - 1);
  return last + (BACKOFF_MS[step] as number);
}

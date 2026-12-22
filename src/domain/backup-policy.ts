/**
 * ADR-0015 §3 (B6) and AC22.9: when the scheduled backup is due, and which local plain backups
 * may be pruned. Pure: time arrives as a parameter (PRODUCT A5).
 */
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
/** A last success older than this is caught up at once (start-up after sleep or downtime). */
const CATCH_UP_AFTER_MS = 24 * HOUR_MS;
/** A failed catch-up is retried after this long, never on every 60 s tour. */
export const RETRY_AFTER_MS = HOUR_MS;
/** B6: a recorded time more than this ahead of `now` (the clock stepped back) is not trusted. */
export const FUTURE_TOLERANCE_MS = MINUTE_MS;

/** Review D-b (B6): `at`, or null when it lies more than a minute ahead of `now`. */
export function trustedPast(at: Date | null, now: Date): Date | null {
  return at !== null && at.getTime() - now.getTime() > FUTURE_TOLERANCE_MS ? null : at;
}

/** Minutes and seconds past local midnight of `now` in `timeZone`. */
function localClock(now: Date, timeZone: string): { minutes: number; ms: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    minutes: get("hour") * 60 + get("minute"),
    ms: get("second") * 1_000 + now.getUTCMilliseconds(),
  };
}

/**
 * Due when no attempt was made since the most recent daily slot (`dailyAt`, local time in
 * `timeZone`), or when the last success is older than 24 h and the last attempt is an hour old.
 * A clock jump over one or more slots therefore gives one run, never one per missed day.
 * A success or attempt more than a minute in the future is ignored (review D-b, B6).
 */
export function isDue(input: {
  now: Date;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  dailyAt: string;
  timeZone: string;
}): boolean {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.dailyAt);
  if (!match) throw new Error(`dailyAt must be HH:MM, got ${input.dailyAt}`);
  const daily = Number(match[1]) * 60 + Number(match[2]);
  const now = input.now.getTime();
  const clock = localClock(input.now, input.timeZone);
  const sinceSlot = (clock.minutes - daily + 1_440) % 1_440;
  const slot = now - sinceSlot * MINUTE_MS - clock.ms;
  const attempt = trustedPast(input.lastAttemptAt, input.now)?.getTime() ?? null;
  if (attempt === null || attempt < slot) return true;
  const success = trustedPast(input.lastSuccessAt, input.now)?.getTime() ?? null;
  const stale = success === null || now - success > CATCH_UP_AFTER_MS;
  return stale && now - attempt >= RETRY_AFTER_MS;
}

/**
 * ADR-0015 §7 (review 5): the certificate is checked hourly, independent of the backup. A check
 * from the future (the clock stepped back, B6) is not trusted.
 */
export function isCertCheckDue(input: { now: Date; lastCheckedAt: Date | null }): boolean {
  if (input.lastCheckedAt === null) return true;
  const age = input.now.getTime() - input.lastCheckedAt.getTime();
  return age >= HOUR_MS || age < 0;
}

/** One local backup directory: `ok` = complete, verified and (unless offsite is off) uploaded. */
export type LocalBackup = { stamp: string; ok: boolean };

/**
 * AC22.9: the stamps to delete. The newest `keep` backups stay, and the newest successful one
 * stays whatever `keep` is, even when newer runs failed or were INCOMPLETE.
 */
export function selectLocalPrune(backups: LocalBackup[], keep: number): string[] {
  const newestFirst = [...backups].sort((a, b) => b.stamp.localeCompare(a.stamp));
  const newestOk = newestFirst.find((x) => x.ok)?.stamp;
  return newestFirst
    .slice(Math.max(0, keep))
    .map((x) => x.stamp)
    .filter((stamp) => stamp !== newestOk);
}

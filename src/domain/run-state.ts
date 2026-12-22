/**
 * AC23C.3: how long a corrupt run.json keeps `stale_backup` open, and how often ops may run because
 * of one. Pure: time arrives as a parameter (PRODUCT A5).
 */
import { RETRY_AFTER_MS, trustedPast } from "./backup-policy";

/** The monitor tours at least hourly, so it sees the condition at least once in this window. */
const CORRUPT_OPEN_MS = 2 * 3_600_000;

type Corruption = { corruptAt: Date | null; lastSuccessAt: Date | null; now: Date };

/**
 * Open until a backup succeeded after the corruption AND 2 h passed. ops drops `lastSuccessAt` when
 * it finds the file corrupt, so any success in the record is a later one; no clocks are compared.
 * A `corruptAt` in the future is open.
 */
export function corruptionOpen({ corruptAt, lastSuccessAt, now }: Corruption): boolean {
  if (corruptAt === null) return false;
  return lastSuccessAt === null || now.getTime() - corruptAt.getTime() < CORRUPT_OPEN_MS;
}

/** What an ops tour keeps: pulled back to `now` when from the future, then null once closed. */
export function settleCorruptAt(input: Corruption): Date | null {
  if (input.corruptAt === null) return null;
  const corruptAt = trustedPast(input.corruptAt, input.now) ?? input.now;
  return corruptionOpen({ ...input, corruptAt }) ? corruptAt : null;
}

/**
 * One run an hour for a file that reads corrupt on every tour: each run uploads a version the
 * bucket keeps for 30 days. A last run from the future (the clock stepped back) does not count.
 */
export function mayRunOnCorrupt(lastRunAt: Date | null, now: Date): boolean {
  const last = trustedPast(lastRunAt, now);
  return last === null || now.getTime() - last.getTime() >= RETRY_AFTER_MS;
}

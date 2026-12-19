import postgres from "postgres";

/**
 * ADR-0015 §2 (AC22.1, ADR-0013 §3): backup and `retention:clean` exclude each other through one
 * session-level advisory lock, held for the whole run on one dedicated connection. postgres.js
 * reconnects silently, and a new connection does not hold the lock, so `check()` compares the
 * backend pid with the one that took it.
 */
const OPS_LOCK_KEY = "spendgate:backup-clean";
/** `retention:clean` found the lock held (a backup runs): nothing was deleted. */
export const OPS_LOCK_BUSY_EXIT_CODE = 4;
/** A backup waited `BACKUP_LOCK_WAIT_SEC` for the lock and gave up: no backup was written. */
export const OPS_LOCK_TIMEOUT_EXIT_CODE = 5;

export type OpsLock = {
  /** The PostgreSQL backend that holds the lock. */
  pid: number;
  /** The single connection the lock lives on; a backup runs its snapshot transaction on it. */
  sql: postgres.Sql;
  /** Throws unless the lock is still held by `pid`. */
  check: () => Promise<void>;
  release: () => Promise<void>;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tries until `waitMs` has passed (0 = once); `null` when the lock stayed taken. */
export async function acquireOpsLock(
  url: string,
  opts: { waitMs: number; pollMs?: number },
): Promise<OpsLock | null> {
  // Review 6: no lifetime limit (postgres.js recycles a connection after 30–60 min by default),
  // so a long run never loses the lock to a planned reconnect.
  const sql = postgres(url, { max: 1, max_lifetime: null, onnotice: () => {} });
  const deadline = Date.now() + opts.waitMs;
  try {
    for (;;) {
      const [row] = await sql<{ got: boolean; pid: number }[]>`
        SELECT pg_try_advisory_lock(hashtextextended(${OPS_LOCK_KEY}, 0)) AS got,
               pg_backend_pid() AS pid`;
      if (row?.got) return held(sql, row.pid);
      if (Date.now() >= deadline) break;
      await sleep(Math.min(opts.pollMs ?? 5_000, Math.max(deadline - Date.now(), 1)));
    }
  } catch (err) {
    await sql.end({ timeout: 1 });
    throw err;
  }
  await sql.end();
  return null;
}

function held(sql: postgres.Sql, pid: number): OpsLock {
  return {
    pid,
    sql,
    check: async () => {
      const [row] = await sql<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`.catch(() => []);
      if (row?.pid !== pid) throw new Error("ops lock lost: its connection was closed");
    },
    // Closing the session releases a session-level advisory lock.
    release: () => sql.end({ timeout: 5 }),
  };
}

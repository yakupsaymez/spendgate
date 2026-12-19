import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { defaultStorageRoot } from "../server/blob-store";
import { cleanOrphanFiles, markExpiredFiles } from "../server/file-retention";
import { describeError, SafeMessageError } from "../server/log-safe";
import { createDb, databaseUrl } from "./client";
import { acquireOpsLock, OPS_LOCK_BUSY_EXIT_CODE } from "./ops-lock";

/**
 * ADR-0013 §3: `retention:mark` and `retention:clean`, dry run unless `--apply`. Never by the
 * worker; `clean` never while a backup runs (ops lock, ADR-0015 §2). Reads only the variables
 * below plus DATABASE_URL and FILE_STORAGE_DIR, not `loadEnv`: no LLM or SMTP setting is needed.
 */
const whole = (fallback: number) =>
  z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(100_000).default(fallback),
  );
const configSchema = z.object({
  DISCARDED_RETENTION_DAYS: whole(90),
  FILE_CLEANUP_GRACE_HOURS: whole(24),
});

export function retentionConfig(env: Record<string, string | undefined>) {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
    throw new SafeMessageError(`${names.join(", ")} must be a whole number of 0 or more`);
  }
  return {
    days: parsed.data.DISCARDED_RETENTION_DAYS,
    graceHours: parsed.data.FILE_CLEANUP_GRACE_HOURS,
  };
}

const DEV_DATABASE = "spendgate_dev";
const canonical = (path: string) => realpath(path).catch(() => resolve(path));

/**
 * ADR-0013 §4 (owner decision): on the developer's live data both jobs only ever dry-run. The
 * store is compared by real path, so a symlink or `..` to `var/storage/spendgate_dev` is refused.
 */
export async function devGuard(
  url: string,
  root: string,
  devRoot = resolve("var", "storage", DEV_DATABASE),
): Promise<string | null> {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (name === DEV_DATABASE) return `database ${DEV_DATABASE}`;
  const dev = await canonical(devRoot);
  return (await canonical(root)) === dev ? `storage ${dev}` : null;
}

/** `devRoot` is the dev store to refuse; tests pass a temporary one, production never does. */
export async function runRetention(
  argv: string[],
  env: NodeJS.ProcessEnv,
  devRoot?: string,
): Promise<number> {
  const [action, ...flags] = argv;
  const unknown = flags.filter((f) => f !== "--apply");
  if ((action !== "mark" && action !== "clean") || unknown.length > 0) {
    console.error("usage: file-retention <mark|clean> [--apply]");
    return 1;
  }
  const apply = flags.includes("--apply");
  const url = env.DATABASE_URL ?? databaseUrl();
  const root = defaultStorageRoot(env, url);
  const config = retentionConfig(env);
  if (apply) {
    const refused = await devGuard(url, root, devRoot);
    if (refused) {
      console.error(`refused: --apply is not allowed on ${refused}; run without --apply`);
      return 2;
    }
  }
  const { db, close } = createDb(url);
  try {
    const now = new Date();
    const mode = apply ? "apply" : "dry run";
    if (action === "mark") {
      const r = await markExpiredFiles(db, { now, days: config.days, apply });
      console.log(`retention mark (${mode}, ${config.days} days)`);
      console.log(`candidates ${r.candidates}, due ${r.due.length}, not yet ${r.notYet}`);
      console.log(`no start event ${r.noEvent.length} (never marked), marked ${r.marked}`);
      for (const id of r.due) console.log(`due ${id}`);
      for (const id of r.noEvent) console.log(`no-event ${id}`);
    } else {
      // ADR-0015 §2: never while a backup runs, dry or not; the lock is held to the last delete.
      const lock = await acquireOpsLock(url, { waitMs: 0 });
      if (!lock) {
        console.error("refused: a backup holds the ops lock; run retention:clean after it ends");
        return OPS_LOCK_BUSY_EXIT_CODE;
      }
      const r = await cleanOrphanFiles(db, {
        root,
        now,
        graceHours: config.graceHours,
        apply,
        beforeDelete: lock.check,
      }).finally(lock.release);
      console.log(`retention clean (${mode}, grace ${config.graceHours} h)`);
      console.log(`files ${r.files}, referenced ${r.referenced}, young ${r.young}`);
      console.log(`orphans ${r.orphans.length}, deleted ${r.deleted}, skipped ${r.skipped.length}`);
      for (const key of r.orphans) console.log(`orphan ${key}`);
      for (const path of r.skipped) console.log(`skipped ${path}`);
    }
    return 0;
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runRetention(process.argv.slice(2), process.env).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(`file retention failed: ${describeError(err)}`);
      process.exitCode = 1;
    },
  );
}

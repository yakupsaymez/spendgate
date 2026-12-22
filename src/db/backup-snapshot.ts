import { spawn, spawnSync } from "node:child_process";
import { mkdir, open, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { BackupManifest } from "../contracts/backup-manifest";
import { INCOMPLETE_EXIT_CODE } from "../domain/backup-manifest";
import { describeError } from "../server/log-safe";
import { checkBlobs, collectManifestIn } from "./backup-manifest";
import { acquireOpsLock, OPS_LOCK_TIMEOUT_EXIT_CODE } from "./ops-lock";

/**
 * ADR-0015 §1 (K22.1, AC22.1): the database dump, the manifest and the file archive of one backup
 * come from one snapshot, so the app may keep writing. Order: ops lock → REPEATABLE READ READ ONLY
 * → pg_export_snapshot() → pg_dump --snapshot → manifest in the same transaction → archive of the
 * manifest's own file list → COMMIT → unlock. A file uploaded after the snapshot has no row in the
 * dump and is not in the list, so it is in none of the three parts.
 */
export type BackupOptions = {
  url: string;
  storageRoot: string;
  /** Created by the run, or empty: two runs never mix their files. */
  outDir: string;
  /** How long to wait for `retention:clean` to finish (ADR-0015 §2). */
  lockWaitMs: number;
  lockPollMs?: number;
  /** Replaces `pg_dump <url>`, e.g. a container's own client; the URL stays the manifest's. */
  pgDump?: string[];
};
export type BackupResult =
  | { status: "complete" | "incomplete"; dir: string; manifest: BackupManifest; files: number }
  | { status: "locked"; dir: string };
/** Test seams only: run after the lock is taken, just before BEGIN, after the snapshot export. */
export type BackupHooks = {
  afterLock?: (pid: number) => Promise<void>;
  beforeBegin?: (pid: number) => Promise<void>;
  afterSnapshot?: (pid: number) => Promise<void>;
};

/** ADR-0007 §9: what a restorable dump must carry. */
const REQUIRED_TOC = [
  "SCHEMA - drizzle",
  "TABLE drizzle __drizzle_migrations",
  "TABLE DATA drizzle __drizzle_migrations",
  "TRIGGER public ledger_entries ledger_entries_append_only",
  "TRIGGER public audit_events audit_events_append_only",
  "TRIGGER public admin_events admin_events_append_only",
  "TRIGGER public ledger_entries ledger_entries_no_truncate",
  "TRIGGER public audit_events audit_events_no_truncate",
  "TRIGGER public admin_events admin_events_no_truncate",
  "FUNCTION public reject_append_only_mutation",
];

/** libpq reads the password from PGPASSWORD; it never goes on a command line (ADR-0007). */
export function splitPassword(url: string): { url: string; env: NodeJS.ProcessEnv } {
  const u = new URL(url);
  if (!u.password) return { url, env: process.env };
  const password = decodeURIComponent(u.password);
  u.password = "";
  return { url: u.toString(), env: { ...process.env, PGPASSWORD: password } };
}

async function runPgDump(cmd: string[], file: string, env: NodeJS.ProcessEnv): Promise<void> {
  const out = await open(file, "wx");
  try {
    const [bin, ...args] = cmd as [string, ...string[]];
    const child = spawn(bin, args, { env, stdio: ["ignore", out.fd, "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (d) => {
      stderr += d;
    });
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    if (code !== 0) throw new Error(`pg_dump exited ${code}: ${stderr.trim().slice(-300)}`);
  } finally {
    await out.close();
  }
}

function checkToc(file: string): void {
  const list = spawnSync("pg_restore", ["--list", file], { encoding: "utf8" });
  if (list.status !== 0) throw new Error(`pg_restore --list failed: ${list.stderr.trim()}`);
  for (const entry of REQUIRED_TOC) {
    if (!list.stdout.includes(entry)) throw new Error(`dump is missing: ${entry}`);
  }
}

/** The archive holds exactly `keys` (checked by listing it back). */
async function archive(storageRoot: string, keys: string[], dir: string): Promise<void> {
  const listFile = join(dir, ".files");
  await writeFile(listFile, keys.map((k) => `${k}\n`).join(""), { flag: "wx" });
  const tar = spawnSync(
    "tar",
    ["-C", storageRoot, "-czf", join(dir, "files.tar.gz"), "-T", listFile],
    { encoding: "utf8" },
  );
  if (tar.status !== 0) throw new Error(`file archive failed: ${tar.stderr.trim()}`);
  const listed = spawnSync("tar", ["-tzf", join(dir, "files.tar.gz")], { encoding: "utf8" });
  const got = listed.stdout
    .split("\n")
    .filter((l) => l !== "" && !l.endsWith("/"))
    .map((l) => l.replace(/^\.\//, ""))
    .sort();
  const want = [...keys].sort();
  if (listed.status !== 0 || got.join("\n") !== want.join("\n")) {
    throw new Error(`file archive has ${got.length} files, the manifest lists ${want.length}`);
  }
  await rm(listFile);
}

export async function takeBackup(
  opts: BackupOptions,
  hooks: BackupHooks = {},
): Promise<BackupResult> {
  const { url, env } = splitPassword(opts.url);
  const lock = await acquireOpsLock(opts.url, {
    waitMs: opts.lockWaitMs,
    pollMs: opts.lockPollMs,
  });
  if (!lock) return { status: "locked", dir: opts.outDir };
  try {
    await hooks.afterLock?.(lock.pid);
    await mkdir(opts.outDir, { recursive: true });
    if ((await readdir(opts.outDir)).length > 0) {
      throw new Error(`backup directory is not empty: ${opts.outDir}`);
    }
    await hooks.beforeBegin?.(lock.pid);
    return await lock.sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
      // Review 6, D-a: a lock lost since it was taken (postgres.js reconnects silently) fails the
      // run here. The transaction's first query reads its own backend, so no gap is left between
      // the check and BEGIN, and no snapshot is taken on a connection that holds no lock.
      const [me] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      if (me?.pid !== lock.pid) throw new Error("ops lock lost: its connection was closed");
      const [snap] = await tx<{ id: string }[]>`SELECT pg_export_snapshot() AS id`;
      await hooks.afterSnapshot?.(lock.pid);
      const dump = join(opts.outDir, "db.dump");
      const base = opts.pgDump ?? ["pg_dump", url];
      await runPgDump(
        [...base, "--format=custom", "--no-owner", "--no-privileges", `--snapshot=${snap?.id}`],
        dump,
        env,
      );
      checkToc(dump);
      const manifest = await collectManifestIn(tx);
      const broken = await checkBlobs(manifest, opts.storageRoot);
      manifest.incomplete = broken.map((p) => ({
        kind: p.kind as "MISSING_BLOB" | "HASH_MISMATCH",
        detail: p.detail,
      }));
      await writeFile(join(opts.outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
      const bad = new Set(manifest.incomplete.map((p) => p.detail.split(":")[0]));
      const keys = manifest.blobs.map((b) => b.key).filter((k) => !bad.has(k));
      await archive(opts.storageRoot, keys, opts.outDir);
      if (broken.length > 0) {
        const lines = broken.map((p) => `${p.kind} ${p.detail}`);
        await writeFile(
          join(opts.outDir, "INCOMPLETE"),
          [
            `INCOMPLETE backup: recorded files missing or corrupt in the source store ${opts.storageRoot}`,
            ...lines,
            "",
          ].join("\n"),
        );
      }
      // The transaction runs on the lock's own connection: if that connection died, the lock is
      // gone and so is the transaction, and COMMIT (or an earlier query) fails the run.
      return {
        status: broken.length > 0 ? ("incomplete" as const) : ("complete" as const),
        dir: opts.outDir,
        manifest,
        files: keys.length,
      };
    });
  } finally {
    await lock.release().catch(() => {});
  }
}

const cliEnv = z.object({
  BACKUP_LOCK_WAIT_SEC: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(86_400).default(600),
  ),
  PG_DUMP_CMD: z.string().optional(),
});

/** `backup-snapshot <db-url> <storage-dir> <out-dir>`: exit 0 complete, 3 INCOMPLETE, 5 lock timeout. */
async function cli(args: string[]): Promise<number> {
  if (args.length !== 3) {
    console.error("usage: backup-snapshot <db-url> <storage-dir> <out-dir>");
    return 2;
  }
  const [url, storageRoot, outDir] = args as [string, string, string];
  const parsed = cliEnv.safeParse(process.env);
  if (!parsed.success) {
    console.error("backup: BACKUP_LOCK_WAIT_SEC must be a whole number of seconds (0-86400)");
    return 2;
  }
  const { BACKUP_LOCK_WAIT_SEC: waitSec, PG_DUMP_CMD: pgDump } = parsed.data;
  const result = await takeBackup({
    url,
    storageRoot,
    outDir,
    lockWaitMs: waitSec * 1_000,
    pgDump: pgDump?.trim() ? pgDump.trim().split(/\s+/) : undefined,
  });
  if (result.status === "locked") {
    console.error(`backup: retention:clean held the ops lock for ${waitSec} s; no backup written`);
    return OPS_LOCK_TIMEOUT_EXIT_CODE;
  }
  for (const p of result.manifest.incomplete) console.error(`backup: ${p.kind} ${p.detail}`);
  console.error(`backup: snapshot dump, manifest and ${result.files} archived file(s)`);
  return result.status === "incomplete" ? INCOMPLETE_EXIT_CODE : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  cli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(`backup: failed: ${describeError(err)}`);
      process.exitCode = 1;
    },
  );
}

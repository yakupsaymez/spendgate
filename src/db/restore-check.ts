import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import postgres from "postgres";
import { backupManifestSchema } from "../contracts/backup-manifest";
import { describeDrift, inSync } from "../domain/migration-gate";
import { log as defaultLog } from "../server/log";
import { describeError, SafeMessageError } from "../server/log-safe";
import { verifyRestore } from "./backup-manifest";
import { splitPassword } from "./backup-snapshot";
import { checkMigrations } from "./migration-gate";
import { decryptBackup, OBJECT_KEY, sha256File } from "./offsite";
import { type OffsiteReader, restoreReaderFromEnv } from "./offsite-reader";

/**
 * AC22.5 (ADR-0007 §10, ADR-0015 §4, B4): the off-site restore check. It needs the private age
 * identity, which the server never holds, so it is not part of the scheduled ops run; CI runs it
 * in a clean container with a fresh key, a person runs `restore-drill.sh --from` live. It reads
 * one version (the current one unless named), checks the server-written size and sha256 against
 * the bytes, decrypts, then runs the six restore steps on a dedicated drill database. The drill
 * database and the plain copy are removed afterwards, pass or fail.
 */
export type RestoreCheckOptions = {
  reader: OffsiteReader;
  /** The object name (review 3); production's OBJECT_KEY when omitted. */
  key?: string;
  identity: string;
  versionId?: string;
  /** Any database on the server; the drill database is created next to it. */
  adminUrl: string;
  targetDb: string;
  /** A run directory is created inside it and removed afterwards. */
  workDir: string;
  /** The production server bundle (dist-server/server.mjs). */
  serverEntry: string;
  port: number;
  migrationsFolder?: string;
  log?: typeof defaultLog;
};

/** Carries the failed step; the CLI (C7 part 3) reports it. */
class RestoreCheckError extends Error {
  override name = "RestoreCheckError";
  constructor(
    readonly step: string,
    cause: unknown,
  ) {
    super(`restore-check: ${step}: ${describeError(cause)}`);
  }
}

/** The same names restore-drill.sh accepts (ADR-0007 §10); spendgate_dev never matches. */
const DRILL_DB = /^(spendgate_restore_drill|spendgate_[a-z0-9_]*drill[a-z0-9_]*_test)$/;
const STAMP = /^\d{8}T\d{6}Z$/;
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function run(cmd: string, args: string[], env = process.env): Promise<void> {
  const child = spawn(cmd, args, { env, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => {
    stderr += d;
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  // stderr may quote a row or a path: only its length reaches the message (AC20.2).
  if (code !== 0) throw new SafeMessageError(`${cmd} exited ${code} (${stderr.length} B stderr)`);
}

/**
 * B4: server-written metadata is not trusted; size and sha256 must agree with the bytes
 * downloaded. Returns the stamp. Shared with the machine-loss path (restore-offsite.ts).
 */
export async function checkMeta(
  head: Awaited<ReturnType<OffsiteReader["head"]>>,
  file: string,
): Promise<string> {
  if ((await stat(file)).size !== head.size) throw new SafeMessageError("size differs");
  if (head.sha256 !== (await sha256File(file))) throw new SafeMessageError("sha256 differs");
  if (!head.stamp || !STAMP.test(head.stamp)) throw new SafeMessageError("no valid stamp");
  return head.stamp;
}

/** Step 1, `shasum -c` without shasum in the image: every listed file hashes to its line. */
async function verifySums(dir: string): Promise<void> {
  const lines = (await readFile(join(dir, "SHA256SUMS"), "utf8")).split("\n").filter(Boolean);
  if (lines.length === 0) throw new SafeMessageError("SHA256SUMS is empty");
  for (const line of lines) {
    const [sum, name] = line.split("  ") as [string, string];
    if (sha256(await readFile(join(dir, name))) !== sum) {
      throw new SafeMessageError(`${name} does not match SHA256SUMS`);
    }
  }
}

/** The bundle as the container starts it, worker off; a port already answering is refused. */
async function healthz(entry: string, url: string, storage: string, port: number): Promise<void> {
  const probe = () =>
    fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(2_000) }).then(
      (r) => r.status,
      () => 0,
    );
  if ((await probe()) !== 0) throw new SafeMessageError(`port ${port} is already in use`);
  const child = spawn("node", [entry], {
    stdio: "ignore",
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      DATABASE_URL: url,
      FILE_STORAGE_DIR: storage,
      PORT: String(port),
      APP_ORIGIN: `http://localhost:${port}`,
      SMTP_HOST: "smtp.invalid",
      WORKER_ENABLED: "false",
      ALERT_CHANNEL: "disabled",
      UI_DIST_DIR: "",
      // Production refuses the fake adapter; this run never extracts, so the key is never sent.
      ANTHROPIC_API_KEY: "restore-check-never-extracts",
      ANTHROPIC_MODEL: "claude-opus-5-5",
      COMPANY_TAX_ID: "1234567890",
    },
  });
  let exited = false;
  const closed = new Promise<void>((resolve) => child.on("close", () => resolve()));
  void closed.then(() => {
    exited = true;
  });
  try {
    let status = 0;
    for (let i = 0; i < 75 && status !== 200 && !exited; i += 1) {
      await delay(200);
      status = await probe();
    }
    if (status !== 200) throw new SafeMessageError(`/healthz answered ${status}`);
  } finally {
    child.kill("SIGTERM");
    await closed;
  }
}

export async function restoreCheck(o: RestoreCheckOptions): Promise<{
  stamp: string;
  versionId: string;
}> {
  const log = o.log ?? defaultLog;
  if (!DRILL_DB.test(o.targetDb)) {
    throw new RestoreCheckError("target", new SafeMessageError("not a drill database name"));
  }
  const at = async <T>(step: string, fn: () => Promise<T>): Promise<T> => {
    log("info", "restore.step", { step });
    try {
      return await fn();
    } catch (err) {
      log("error", "restore.failed", { step, err: describeError(err) });
      throw new RestoreCheckError(step, err);
    }
  };
  await mkdir(o.workDir, { recursive: true });
  const dir = await mkdtemp(join(o.workDir, "run-"));
  const target = Object.assign(new URL(o.adminUrl), { pathname: `/${o.targetDb}` }).toString();
  const admin = postgres(o.adminUrl, { max: 1, onnotice: () => {} });
  try {
    const file = join(dir, "backup.tar.age");
    const head = await at("download", async () => {
      const key = o.key ?? OBJECT_KEY;
      const h = await o.reader.head(key, o.versionId);
      await o.reader.download(key, h.versionId, file);
      return h;
    });
    const stamp = await at("meta", () => checkMeta(head, file));
    const plain = join(dir, "plain");
    await at("decrypt", () => decryptBackup(file, o.identity, plain));
    await at("sums", () => verifySums(plain));
    await at("pg_restore", async () => {
      await admin`DROP DATABASE IF EXISTS ${admin(o.targetDb)} WITH (FORCE)`;
      await admin`CREATE DATABASE ${admin(o.targetDb)}`;
      const { url, env } = splitPassword(target);
      const args = ["--no-owner", "--no-acl", "--exit-on-error", `--dbname=${url}`];
      await run("pg_restore", [...args, join(plain, "db.dump")], env);
    });
    const storage = join(dir, "storage");
    await at("archive", async () => {
      await mkdir(storage);
      await run("tar", ["-xzf", join(plain, "files.tar.gz"), "-C", storage]);
    });
    await at("manifest", async () => {
      const raw = JSON.parse(await readFile(join(plain, "manifest.json"), "utf8"));
      const problems = await verifyRestore(backupManifestSchema.parse(raw), target, storage);
      const kinds = [...new Set(problems.map((p) => p.kind))].join(",");
      if (problems.length > 0)
        throw new SafeMessageError(`${problems.length} problem(s): ${kinds}`);
    });
    await at("migrations", async () => {
      const { drift, database } = await checkMigrations(target, o.migrationsFolder);
      if (!inSync(drift)) throw new SafeMessageError(describeDrift(drift, database));
    });
    await at("healthz", () => healthz(o.serverEntry, target, storage, o.port));
    log("info", "restore.ok", { stamp, versionId: head.versionId });
    return { stamp, versionId: head.versionId };
  } finally {
    await admin`DROP DATABASE IF EXISTS ${admin(o.targetDb)} WITH (FORCE)`.catch(() => {});
    await admin.end();
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * CLI (`node dist-server/restore-check.mjs`), run by the smoke in a clean ops container: reader
 * key RESTORE_S3_*, RESTORE_AGE_IDENTITY (a throwaway CI key), DATABASE_URL for the server the
 * drill database is made on, optional RESTORE_VERSION_ID and RESTORE_S3_OBJECT_KEY (review 3).
 * Exit 0 pass, 1 a failed step, 2 usage.
 */
async function cli(env: Record<string, string | undefined>): Promise<number> {
  const restore = restoreReaderFromEnv(env);
  const names = [...restore.missing];
  if (!env.RESTORE_AGE_IDENTITY) names.push("RESTORE_AGE_IDENTITY");
  if (!env.DATABASE_URL) names.push("DATABASE_URL");
  if (!restore.reader || names.length > 0) {
    console.error(`restore-check: missing ${names.join(", ")}`);
    return 2;
  }
  try {
    await restoreCheck({
      reader: restore.reader,
      key: restore.key,
      identity: env.RESTORE_AGE_IDENTITY as string,
      versionId: env.RESTORE_VERSION_ID || undefined,
      adminUrl: env.DATABASE_URL as string,
      targetDb: "spendgate_restore_drill",
      workDir: join(tmpdir(), "restore-check"),
      serverEntry: "dist-server/server.mjs",
      port: 3300,
    });
    return 0;
  } catch {
    return 1; // restore.failed is already logged with its step
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await cli(process.env);
}

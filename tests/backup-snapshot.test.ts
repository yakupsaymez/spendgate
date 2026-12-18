import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BackupManifest } from "../src/contracts/backup-manifest";
import { collectManifest, verifyRestore } from "../src/db/backup-manifest";
import { takeBackup } from "../src/db/backup-snapshot";
import { runRetention } from "../src/db/file-retention";
import { acquireOpsLock, OPS_LOCK_BUSY_EXIT_CODE } from "../src/db/ops-lock";
import { cleanOrphanFiles } from "../src/server/file-retention";
import { assertTestDatabaseName } from "./db-guard";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// AC22.1 / K22.1 (ADR-0015 §1): dump, manifest and file archive come from one snapshot while the
// app keeps writing; backup and `retention:clean` exclude each other through one advisory lock.
const URL_ = process.env.DATABASE_URL as string;
const RESTORE_DB = "spendgate_snapshot_restore_test";
const restoreUrl = (() => {
  const u = new URL(URL_);
  u.pathname = `/${RESTORE_DB}`;
  return u.toString();
})();
const PGPASSWORD = decodeURIComponent(new URL(URL_).password) || process.env.PGPASSWORD;
const withoutPassword = (url: string) => {
  const u = new URL(url);
  u.password = "";
  return u.toString();
};

async function restore(dir: string): Promise<string> {
  assertTestDatabaseName(restoreUrl);
  const admin = new URL(URL_);
  admin.pathname = "/postgres";
  const sql = postgres(admin.toString(), { onnotice: () => {} });
  try {
    await sql.unsafe(`DROP DATABASE IF EXISTS "${RESTORE_DB}" WITH (FORCE)`);
    await sql.unsafe(`CREATE DATABASE "${RESTORE_DB}"`);
  } finally {
    await sql.end();
  }
  const run = spawnSync(
    "pg_restore",
    ["--no-owner", "--no-acl", "--exit-on-error", "-d", withoutPassword(restoreUrl), "db.dump"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, PGPASSWORD } },
  );
  expect(run.status, run.stderr).toBe(0);
  const files = join(dir, "restored-files");
  mkdirSync(files);
  expect(spawnSync("tar", ["-xzf", join(dir, "files.tar.gz"), "-C", files]).status).toBe(0);
  return files;
}

const archived = (dir: string) =>
  spawnSync("tar", ["-tzf", join(dir, "files.tar.gz")], { encoding: "utf8" })
    .stdout.split("\n")
    .map((l) => l.replace(/^\.\//, ""))
    .filter((l) => /^[0-9a-f]{2}\/[0-9a-f]{64}$/.test(l))
    .sort();

const manifestOf = (dir: string) =>
  JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as BackupManifest;

describe("AC22.1 consistent backup under writes (ADR-0015 §1)", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let work = "";
  let n = 0;
  const outDir = () => join(work, `out-${++n}`);
  const opts = (extra: Partial<Parameters<typeof takeBackup>[0]> = {}) => ({
    url: URL_,
    storageRoot: h.blobRoot,
    outDir: outDir(),
    lockWaitMs: 0,
    ...extra,
  });

  const approvedUpload = async (title: string, amount: number) => {
    const res = await s.uploadFile(
      asFile(demoPdf(title), `${title}.pdf`),
      output({ ...netInvoice(amount, "2031-07-15"), invoiceNo: title }),
    );
    expect(res.status).toBe(201);
    const doc = (await res.json()) as { id: string; file: { sha256: string } };
    const token = await s.submitOk(doc.id);
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    return `${doc.file.sha256.slice(0, 2)}/${doc.file.sha256}`;
  };

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-snapshot-"));
    expect((await s.setEnvelope(10_000_000, "2031-07")).status).toBe(200);
    await approvedUpload("SNAP-BEFORE", 10_000);
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it("a document, a ledger row and a file committed after the snapshot are in none of the three parts; the restore verifies clean", async () => {
    let lateKey = "";
    let before: BackupManifest | undefined;
    const result = await takeBackup(opts(), {
      afterSnapshot: async () => {
        before = await collectManifest(URL_);
        lateKey = await approvedUpload("SNAP-LATE", 20_000);
      },
    });
    expect(result.status).toBe("complete");
    expect(existsSync(join(h.blobRoot, lateKey))).toBe(true);
    const manifest = manifestOf(result.dir);
    expect(manifest).toEqual(before);
    expect(manifest.blobs.map((b) => b.key)).not.toContain(lateKey);
    expect(await collectManifest(URL_)).not.toEqual(manifest);
    expect(archived(result.dir)).toEqual(manifest.blobs.map((b) => b.key).sort());
    const files = await restore(result.dir);
    expect(await verifyRestore(manifest, restoreUrl, files)).toEqual([]);
  }, 60_000);

  it("the archive holds exactly the manifest's files minus the incomplete ones", async () => {
    const extra = await approvedUpload("SNAP-MISSING", 5_000);
    const store = join(work, "broken-store");
    spawnSync("cp", ["-R", h.blobRoot, store]);
    unlinkSync(join(store, extra));
    const result = await takeBackup(opts({ storageRoot: store }));
    expect(result.status).toBe("incomplete");
    const manifest = manifestOf(result.dir);
    expect(manifest.incomplete).toEqual([{ kind: "MISSING_BLOB", detail: extra }]);
    const expected = manifest.blobs.map((b) => b.key).filter((k) => k !== extra);
    expect(archived(result.dir)).toEqual(expected.sort());
    expect(readFileSync(join(result.dir, "INCOMPLETE"), "utf8")).toContain(extra);
  }, 60_000);

  it("waits for the lock, then gives up with the lock-timeout status and writes nothing", async () => {
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    expect(lock).not.toBeNull();
    try {
      const started = Date.now();
      const dir = outDir();
      const result = await takeBackup({
        ...opts(),
        outDir: dir,
        lockWaitMs: 1_000,
        lockPollMs: 200,
      });
      expect(result.status).toBe("locked");
      expect(Date.now() - started).toBeGreaterThanOrEqual(1_000);
      expect(existsSync(join(dir, "db.dump"))).toBe(false);
    } finally {
      await lock?.release();
    }
  }, 30_000);

  it("fails when its lock connection is killed mid-run", async () => {
    const killer = postgres(URL_, { max: 1, onnotice: () => {} });
    try {
      await expect(
        takeBackup(opts(), {
          afterSnapshot: async (pid) => {
            await killer`SELECT pg_terminate_backend(${pid})`;
          },
        }),
      ).rejects.toThrow();
    } finally {
      await killer.end();
    }
  }, 60_000);

  // Review 6: postgres.js reconnects silently; a lock lost between acquiring it and BEGIN must
  // fail the run before a snapshot is taken on a connection that holds no lock.
  it("fails before any snapshot when its lock connection is lost before the transaction", async () => {
    const killer = postgres(URL_, { max: 1, onnotice: () => {} });
    let snapshots = 0;
    try {
      await expect(
        takeBackup(opts(), {
          afterLock: async (pid) => {
            await killer`SELECT pg_terminate_backend(${pid})`;
            // Let the client notice the closed socket: the next query then reconnects silently.
            await new Promise((r) => setTimeout(r, 300));
          },
          afterSnapshot: async () => {
            snapshots++;
          },
        }),
      ).rejects.toThrow(/ops lock lost/);
      expect(snapshots).toBe(0);
    } finally {
      await killer.end();
    }
  }, 60_000);

  // Review D-a: the same loss in the last gap before BEGIN. The pid is checked by the
  // transaction's own first query, so a silent reconnect there never takes a snapshot either.
  it("fails before any snapshot when its lock connection is lost just before BEGIN", async () => {
    const killer = postgres(URL_, { max: 1, onnotice: () => {} });
    let snapshots = 0;
    try {
      await expect(
        takeBackup(opts(), {
          beforeBegin: async (pid) => {
            await killer`SELECT pg_terminate_backend(${pid})`;
            await new Promise((r) => setTimeout(r, 300));
          },
          afterSnapshot: async () => {
            snapshots++;
          },
        }),
      ).rejects.toThrow(/ops lock lost/);
      expect(snapshots).toBe(0);
    } finally {
      await killer.end();
    }
  }, 60_000);

  it("the lock connection has no lifetime limit (review 6)", async () => {
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      expect(lock?.sql.options.max_lifetime).toBeNull();
    } finally {
      await lock?.release();
    }
  });

  it("retention:clean, dry or --apply, exits with the busy code while a backup holds the lock and deletes nothing", async () => {
    const orphan = join(h.blobRoot, "ee", `ee${"0".repeat(62)}`);
    mkdirSync(join(h.blobRoot, "ee"), { recursive: true });
    spawnSync("sh", ["-c", `printf orphan > '${orphan}'`]);
    const env = {
      DATABASE_URL: URL_,
      FILE_STORAGE_DIR: h.blobRoot,
      FILE_CLEANUP_GRACE_HOURS: "0",
    };
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      expect(await runRetention(["clean"], env, join(work, "no-dev"))).toBe(
        OPS_LOCK_BUSY_EXIT_CODE,
      );
      expect(await runRetention(["clean", "--apply"], env, join(work, "no-dev"))).toBe(
        OPS_LOCK_BUSY_EXIT_CODE,
      );
      expect(existsSync(orphan)).toBe(true);
    } finally {
      await lock?.release();
    }
    expect(await runRetention(["clean", "--apply"], env, join(work, "no-dev"))).toBe(0);
    expect(existsSync(orphan)).toBe(false);
  }, 30_000);

  it("retention:clean stops before the next delete once its lock connection is gone", async () => {
    mkdirSync(join(h.blobRoot, "ef"), { recursive: true });
    const orphans = [1, 2].map((i) => join(h.blobRoot, "ef", `ef${String(i).repeat(62)}`));
    for (const o of orphans) spawnSync("sh", ["-c", `printf orphan > '${o}'`]);
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    expect(lock).not.toBeNull();
    const killer = postgres(URL_, { max: 1, onnotice: () => {} });
    try {
      await killer`SELECT pg_terminate_backend(${lock?.pid as number})`;
      await expect(
        cleanOrphanFiles(h.conn.db, {
          root: h.blobRoot,
          now: new Date(),
          graceHours: 0,
          apply: true,
          beforeDelete: () => (lock as NonNullable<typeof lock>).check(),
        }),
      ).rejects.toThrow(/lock/);
      for (const o of orphans) expect(existsSync(o)).toBe(true);
    } finally {
      await killer.end();
      await lock?.release().catch(() => {});
    }
  }, 30_000);
});

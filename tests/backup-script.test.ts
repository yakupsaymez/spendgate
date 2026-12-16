import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BackupManifest } from "../src/contracts/backup-manifest";
import { markExpiredFiles } from "../src/server/file-retention";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// The URL never carries the password (ADR-0007): CI's password moves to PGPASSWORD.
const raw = new URL(process.env.DATABASE_URL as string);
const PGPASSWORD = decodeURIComponent(raw.password);
raw.password = "";
const DB_URL = raw.toString();

describe("scripts/backup.sh (AC12.2): INCOMPLETE source store, passwords off the command line", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let work = "";
  let ghStub = "";
  let keys: string[] = [];
  let pgDumpMatchesServer = false;

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-backup-"));
    // No network: a stub `gh` answers both exports with an empty list.
    ghStub = join(work, "bin");
    mkdirSync(ghStub);
    writeFileSync(join(ghStub, "gh"), "#!/bin/sh\necho '[]'\n");
    chmodSync(join(ghStub, "gh"), 0o755);
    for (const title of ["backup script missing", "backup script corrupt"]) {
      const res = await s.uploadFile(
        asFile(demoPdf(title), `${title}.pdf`),
        output(netInvoice(10_000, "2031-06-15")),
      );
      expect(res.status).toBe(201);
    }
    const rows = (await h.conn.db.execute(sql`
      SELECT file_storage_key AS key FROM documents WHERE file_storage_key IS NOT NULL ORDER BY 1
    `)) as unknown as { key: string }[];
    keys = rows.map((r) => r.key);
    const [server] = (await h.conn.db.execute(
      sql`SELECT current_setting('server_version_num')::int / 10000 AS major`,
    )) as unknown as { major: number }[];
    const client = /(\d+)\.\d+/.exec(execFileSync("pg_dump", ["--version"], { encoding: "utf8" }));
    pgDumpMatchesServer = Number(client?.[1]) >= (server?.major ?? 0);
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  let runs = 0;
  // A fresh OUT_ROOT per run: backup.sh never reuses a <stamp> directory.
  const runBackup = (url: string, store: string) =>
    spawnSync("bash", ["scripts/backup.sh", url, join(work, `out-${++runs}`), store], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${ghStub}:${process.env.PATH}`, PGPASSWORD },
      timeout: 120_000,
    });

  it("refuses a database URL that carries a password", () => {
    const withPassword = new URL(DB_URL);
    withPassword.username = withPassword.username || "spendgate";
    withPassword.password = "secret";
    const run = runBackup(withPassword.toString(), h.blobRoot);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/refusing a database URL with a password/);
  });

  it("writes db.dump and the manifest, records broken keys, marks INCOMPLETE and exits 3", (ctx) => {
    if (!pgDumpMatchesServer) ctx.skip();
    const store = join(work, "broken-store");
    cpSync(h.blobRoot, store, { recursive: true });
    const [missing, corrupt] = keys as [string, string];
    unlinkSync(join(store, missing));
    chmodSync(join(store, corrupt), 0o644);
    writeFileSync(join(store, corrupt), "not the uploaded bytes");

    const run = runBackup(DB_URL, store);
    expect(run.status).toBe(3);
    expect(run.stderr).toMatch(/INCOMPLETE/);
    const out = run.stdout.trim().split("\n").pop() as string;
    for (const f of ["db.dump", "manifest.json", "files.tar.gz", "repo.bundle", "INCOMPLETE"]) {
      expect(existsSync(join(out, f)), f).toBe(true);
    }
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as BackupManifest;
    expect(manifest.blobs.map((b) => b.key)).toEqual(keys);
    expect(manifest.incomplete).toEqual([
      { kind: "MISSING_BLOB", detail: missing },
      expect.objectContaining({ kind: "HASH_MISMATCH" }),
    ]);
    expect(manifest.incomplete[1]?.detail).toContain(corrupt);
    const report = readFileSync(join(out, "INCOMPLETE"), "utf8");
    expect(report).toContain(missing);
    expect(report).toContain(corrupt);
    // The INCOMPLETE marker itself is covered by the checksums.
    expect(readFileSync(join(out, "SHA256SUMS"), "utf8")).toMatch(/ INCOMPLETE$/m);
    expect(spawnSync("shasum", ["-a", "256", "-c", "SHA256SUMS"], { cwd: out }).status).toBe(0);
  }, 120_000);

  it("a healthy store gives a complete backup with exit 0 and no INCOMPLETE marker", (ctx) => {
    if (!pgDumpMatchesServer) ctx.skip();
    const run = runBackup(DB_URL, h.blobRoot);
    expect(run.status, run.stderr).toBe(0);
    const out = run.stdout.trim().split("\n").pop() as string;
    expect(existsSync(join(out, "INCOMPLETE"))).toBe(false);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as BackupManifest;
    expect(manifest.incomplete).toEqual([]);
  }, 120_000);

  it("a purged row's missing file is expected: complete backup, exit 0", async (ctx) => {
    if (!pgDumpMatchesServer) ctx.skip();
    const res = await s.uploadFile(
      asFile(demoPdf("backup script purged"), "backup script purged.pdf"),
      output({ ...netInvoice(10_000, "2031-06-16"), invoiceNo: "BACKUP-PURGED" }),
    );
    const doc = (await res.json()) as { id: string; file: { sha256: string } };
    expect((await s.discard(doc.id)).status).toBe(200);
    const future = new Date(Date.now() + 365 * 86_400_000);
    await markExpiredFiles(h.conn.db, { now: future, days: 90, apply: true });
    const store = join(work, "purged-store");
    cpSync(h.blobRoot, store, { recursive: true });
    const purgedKey = `${doc.file.sha256.slice(0, 2)}/${doc.file.sha256}`;
    unlinkSync(join(store, purgedKey));

    const run = runBackup(DB_URL, store);
    expect(run.status, run.stderr).toBe(0);
    const out = run.stdout.trim().split("\n").pop() as string;
    expect(existsSync(join(out, "INCOMPLETE"))).toBe(false);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as BackupManifest;
    expect(manifest.blobs.map((b) => b.key)).not.toContain(purgedKey);
    expect(manifest.incomplete).toEqual([]);
  }, 120_000);
});

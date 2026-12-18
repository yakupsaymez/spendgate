import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BACKUP_FILES, decryptBackup, encryptBackup, OBJECT_KEY } from "../src/db/offsite";
import { type OffsiteReader, s3Reader } from "../src/db/offsite-reader";
import { runOnce } from "../src/db/ops-run";
import { restoreCheck } from "../src/db/restore-check";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// AC22.5 (ADR-0007 §10, ADR-0015 §4, B4): the restore check downloads the current version, checks
// its metadata, decrypts it and runs the six restore steps on a dedicated drill database.
const URL_ = process.env.DATABASE_URL as string;
const ADMIN_URL = Object.assign(new URL(URL_), { pathname: "/postgres" }).toString();
const TARGET = "spendgate_restore_check_drill_test";
const DIST = "var/test-dist/restore-check";
const STAMP = "20261217T000030Z";
const PORT = 3297;
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const SIX = ["sums", "pg_restore", "archive", "manifest", "migrations", "healthz"];

function fakeReader(bytes: Buffer, meta: { sha256?: string; stamp?: string } = {}) {
  let downloads = 0;
  const reader: OffsiteReader = {
    async head(_key, versionId) {
      return {
        versionId: versionId ?? "v-current",
        size: bytes.length,
        sha256: meta.sha256 ?? sha256(bytes),
        stamp: meta.stamp ?? STAMP,
      };
    },
    async download(_key, _versionId, file) {
      downloads += 1;
      writeFileSync(file, bytes, { flag: "wx" });
    },
  };
  return { reader, downloads: () => downloads };
}

describe("restore check (AC22.5)", () => {
  const s = setupDocumentsSuite("fake");
  let work = "";
  let identity = "";
  let cipher = Buffer.alloc(0);
  let n = 0;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const targetExists = async () =>
    (await admin`SELECT 1 FROM pg_database WHERE datname = ${TARGET}`).length > 0;

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-restore-check-"));
    identity = await generateX25519Identity();
    const res = await s.uploadFile(
      asFile(demoPdf("RC-1"), "RC-1.pdf"),
      output({ ...netInvoice(10_000, "2031-07-15"), invoiceNo: "RC-1" }),
    );
    expect(res.status).toBe(201);
    let sent = Buffer.alloc(0);
    const state = await runOnce(
      {
        DATABASE_URL: URL_,
        FILE_STORAGE_DIR: s.h.blobRoot,
        BACKUP_OUT_DIR: join(work, "backups"),
        OPS_STATE_DIR: join(work, "state"),
        BACKUP_LOCK_WAIT_SEC: "0",
        BACKUP_S3_ENDPOINT: "https://s3.example.invalid",
        BACKUP_S3_REGION: "eu-central-003",
        BACKUP_S3_BUCKET: "spendgate-test",
        BACKUP_S3_ACCESS_KEY_ID: "placeholder-id",
        BACKUP_S3_SECRET_ACCESS_KEY: "placeholder-secret",
        BACKUP_AGE_RECIPIENT: await identityToRecipient(identity),
      },
      {
        now: () => new Date("2026-12-17T00:00:30Z"),
        log: () => {},
        store: {
          async put(_key, file) {
            sent = readFileSync(file);
            return { versionId: "v1" };
          },
          async listVersions() {
            return [{ versionId: "v1", size: sent.length, isLatest: true }];
          },
        },
      },
    );
    expect(state.status).toBe("ok");
    cipher = sent;
    // The production bundle, built apart from dist-server/ so no other test file races on it.
    execFileSync(
      "npx",
      [
        "vite",
        "build",
        "--config",
        "vite.server.config.ts",
        "--outDir",
        DIST,
        "--logLevel",
        "warn",
      ],
      { stdio: "inherit" },
    );
  }, 180_000);
  afterAll(async () => {
    await admin`DROP DATABASE IF EXISTS ${admin(TARGET)} WITH (FORCE)`;
    await admin.end();
    rmSync(work, { recursive: true, force: true });
  });

  /** Decrypts the backup, lets `mutate` change it, optionally re-sums, and encrypts it again. */
  async function repack(mutate: (dir: string) => void, resum = true): Promise<Buffer> {
    const base = join(work, `repack-${++n}`);
    mkdirSync(base);
    writeFileSync(join(base, "in.age"), cipher);
    await decryptBackup(join(base, "in.age"), identity, join(base, "plain"));
    mutate(join(base, "plain"));
    if (resum) {
      const lines = BACKUP_FILES.filter((f) => f !== "SHA256SUMS").map(
        (f) => `${sha256(readFileSync(join(base, "plain", f)))}  ${f}\n`,
      );
      writeFileSync(join(base, "plain", "SHA256SUMS"), lines.join(""));
    }
    await encryptBackup(
      join(base, "plain"),
      await identityToRecipient(identity),
      join(base, "out"),
    );
    return readFileSync(join(base, "out"));
  }

  function run(reader: OffsiteReader, over: Partial<Parameters<typeof restoreCheck>[0]> = {}) {
    const steps: string[] = [];
    const lines: string[] = [];
    const promise = restoreCheck({
      reader,
      identity,
      adminUrl: ADMIN_URL,
      targetDb: TARGET,
      workDir: join(work, `check-${++n}`),
      serverEntry: join(DIST, "server.mjs"),
      port: PORT,
      log: (level, msg, fields = {}) => {
        lines.push(JSON.stringify({ level, msg, ...fields }));
        if (msg === "restore.step") steps.push(String(fields.step));
      },
      ...over,
    });
    return { promise, steps, lines };
  }

  it("downloads the current version, checks it and runs the six steps in order", async () => {
    const { reader, downloads } = fakeReader(cipher);
    const r = run(reader);
    await expect(r.promise).resolves.toEqual({ stamp: STAMP, versionId: "v-current" });
    expect(r.steps).toEqual(["download", "meta", "decrypt", ...SIX]);
    expect(downloads()).toBe(1);
    expect(r.lines.join("\n")).not.toContain(identity);
    // The drill database is dropped and the plain copy removed once the check is done.
    expect(await targetExists()).toBe(false);
  }, 60_000);

  it("downloads a given version", async () => {
    const r = run(fakeReader(cipher).reader, { versionId: "v-older" });
    await expect(r.promise).resolves.toEqual({ stamp: STAMP, versionId: "v-older" });
  }, 60_000);

  it("refuses a non-drill target before downloading anything", async () => {
    const fake = fakeReader(cipher);
    const r = run(fake.reader, { targetDb: "spendgate_dev" });
    await expect(r.promise).rejects.toMatchObject({ step: "target" });
    expect(fake.downloads()).toBe(0);
  });

  it("fails at meta when the downloaded bytes do not match the recorded sha256", async () => {
    const r = run(fakeReader(cipher, { sha256: "0".repeat(64) }).reader);
    await expect(r.promise).rejects.toMatchObject({ step: "meta" });
    expect(await targetExists()).toBe(false);
  });

  it("fails at decrypt with the wrong identity", async () => {
    const r = run(fakeReader(cipher).reader, { identity: await generateX25519Identity() });
    await expect(r.promise).rejects.toMatchObject({ step: "decrypt" });
    expect(await targetExists()).toBe(false);
  });

  it("fails at sums when a file no longer matches SHA256SUMS", async () => {
    const bytes = await repack((d) => writeFileSync(join(d, "build-info.json"), "{}\n"), false);
    const r = run(fakeReader(bytes).reader);
    await expect(r.promise).rejects.toMatchObject({ step: "sums" });
    expect(await targetExists()).toBe(false);
  });

  it("fails at pg_restore on a broken dump", async () => {
    const bytes = await repack((d) => writeFileSync(join(d, "db.dump"), "not a dump"));
    await expect(run(fakeReader(bytes).reader).promise).rejects.toMatchObject({
      step: "pg_restore",
    });
  }, 60_000);

  it("fails at archive on a broken file archive", async () => {
    const bytes = await repack((d) => writeFileSync(join(d, "files.tar.gz"), "not a tarball"));
    await expect(run(fakeReader(bytes).reader).promise).rejects.toMatchObject({
      step: "archive",
    });
  }, 60_000);

  it("fails at manifest when the restore does not match it", async () => {
    const bytes = await repack((d) => {
      const m = JSON.parse(readFileSync(join(d, "manifest.json"), "utf8"));
      m.tables.documents += 1;
      writeFileSync(join(d, "manifest.json"), JSON.stringify(m));
    });
    await expect(run(fakeReader(bytes).reader).promise).rejects.toMatchObject({
      step: "manifest",
    });
  }, 60_000);

  it("fails at migrations when the journal is ahead of the restored database", async () => {
    const folder = join(work, "drizzle-ahead");
    cpSync("drizzle", folder, { recursive: true });
    const journalPath = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries.push({ ...journal.entries.at(-1), idx: 9999, tag: "9999_ahead" });
    writeFileSync(journalPath, JSON.stringify(journal));
    writeFileSync(join(folder, "9999_ahead.sql"), "SELECT 1;\n");
    const r = run(fakeReader(cipher).reader, { migrationsFolder: folder });
    await expect(r.promise).rejects.toMatchObject({ step: "migrations" });
  }, 60_000);

  it("fails at healthz when the production bundle does not answer 200", async () => {
    const entry = join(work, "exits.mjs");
    writeFileSync(entry, "process.exit(1);\n");
    const r = run(fakeReader(cipher).reader, { serverEntry: entry });
    await expect(r.promise).rejects.toMatchObject({ step: "healthz" });
    expect(await targetExists()).toBe(false);
  }, 60_000);
});

describe("restore-check CLI (C7 part 3, the smoke's entry point)", () => {
  it("names the missing variables only and exits 2 before touching anything", () => {
    const res = spawnSync("npx", ["tsx", "src/db/restore-check.ts"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DATABASE_URL: "postgres://u:db-secret-value@127.0.0.1:1/x",
        RESTORE_S3_SECRET_ACCESS_KEY: "s3-secret-value",
      },
    });
    expect(res.status).toBe(2);
    for (const name of [
      "RESTORE_S3_ENDPOINT",
      "RESTORE_S3_ACCESS_KEY_ID",
      "RESTORE_AGE_IDENTITY",
    ]) {
      expect(res.stderr).toContain(name);
    }
    expect(`${res.stdout}${res.stderr}`).not.toMatch(/db-secret-value|s3-secret-value/);
  });
});

describe("S3 reader: HEAD and GET of one version on a loopback server (B4)", () => {
  const seen: { method?: string; url?: string }[] = [];
  const body = Buffer.from("age-encryption.org/v1 fake container");
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url });
    const headers = {
      "x-amz-version-id": "ver-7",
      "x-amz-meta-sha256": sha256(body),
      "x-amz-meta-stamp": STAMP,
      "content-length": String(body.length),
      etag: '"e"',
    };
    res.writeHead(200, headers).end(req.method === "GET" ? body : undefined);
  });
  const cfg = {
    region: "eu-central-003",
    bucket: "spendgate-test",
    accessKeyId: "placeholder-read-id",
    secretAccessKey: "placeholder-read-secret",
  };
  let endpoint = "";
  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("reads versionId, size and the two metadata fields, then downloads that version", async () => {
    const reader = s3Reader({ ...cfg, endpoint });
    expect(await reader.head(OBJECT_KEY, "ver-7")).toEqual({
      versionId: "ver-7",
      size: body.length,
      sha256: sha256(body),
      stamp: STAMP,
    });
    const file = join(mkdtempSync(join(tmpdir(), "spendgate-s3r-")), "c.age");
    await reader.download(OBJECT_KEY, "ver-7", file);
    expect(readFileSync(file).equals(body)).toBe(true);
    for (const s of seen) {
      expect(s.url?.split("?")[0]).toBe(`/${cfg.bucket}/${OBJECT_KEY}`);
      expect(s.url).toContain("versionId=ver-7");
    }
    expect(seen.map((s) => s.method)).toEqual(["HEAD", "GET"]);
  });
});

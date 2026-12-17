import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Decrypter, Encrypter } from "age-encryption";

/**
 * ADR-0015 §4 (AC22.2–AC22.4): the scheduled backup leaves the machine only as one age (X25519)
 * container, uploaded as a new version of one fixed object key. The server holds the recipient
 * (public key) only; decryption here serves tests and CI, the live restore uses stock `age -d`.
 */

/** Exactly these go into the container; `INCOMPLETE` never does, since such a run is not uploaded. */
export const BACKUP_FILES = [
  "db.dump",
  "manifest.json",
  "files.tar.gz",
  "build-info.json",
  "SHA256SUMS",
] as const;
/** One key with bucket versioning: the latest successful backup is always the current version. */
export const OBJECT_KEY = "spendgate/backup.tar.age";

type WebBytes = ReadableStream<Uint8Array>;
const toWeb = (r: Readable) => Readable.toWeb(r) as unknown as WebBytes;
const fromWeb = (w: WebBytes) => Readable.fromWeb(w as unknown as WebReadableStream<Uint8Array>);

async function waitExit(child: ReturnType<typeof spawn>, what: string): Promise<void> {
  let stderr = "";
  child.stderr?.on("data", (d) => {
    stderr += d;
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (code !== 0) throw new Error(`${what} exited ${code}: ${stderr.trim().slice(-300)}`);
}

/** Packs the five files of `dir` with `tar` and streams them through age into `outFile`. */
export async function encryptBackup(
  dir: string,
  recipient: string,
  outFile: string,
): Promise<void> {
  for (const name of BACKUP_FILES) {
    if (!(await stat(join(dir, name)).catch(() => null))?.isFile()) {
      throw new Error(`backup directory lacks ${name}: ${dir}`);
    }
  }
  const enc = new Encrypter();
  enc.addRecipient(recipient);
  const tar = spawn("tar", ["-cf", "-", "-C", dir, ...BACKUP_FILES], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = waitExit(tar, "tar");
  try {
    const cipher = await enc.encrypt(toWeb(tar.stdout as Readable));
    await pipeline(fromWeb(cipher), createWriteStream(outFile, { flags: "wx" }));
    await exited;
  } catch (err) {
    tar.kill();
    await rm(outFile, { force: true });
    throw err;
  }
}

/**
 * AC22.3: decrypts into a temporary file first; only a fully authenticated container is unpacked,
 * and only into `destDir`, which must not exist yet. age authenticates chunk by chunk, so a cut
 * file yields valid plaintext before it fails: nothing of it may reach `destDir`.
 */
export async function decryptBackup(
  file: string,
  identity: string,
  destDir: string,
): Promise<void> {
  if (!identity.startsWith("AGE-SECRET-KEY-1")) throw new Error("decrypt: no age identity given");
  const work = await mkdtemp(join(dirname(destDir), `.${basename(destDir)}.partial-`));
  try {
    const dec = new Decrypter();
    dec.addIdentity(identity);
    const plain = join(work, "backup.tar");
    const stream = await dec.decrypt(toWeb(createReadStream(file)));
    await pipeline(fromWeb(stream), createWriteStream(plain, { flags: "wx" }));
    const listed = spawnSync("tar", ["-tf", plain], { encoding: "utf8" });
    const names = listed.stdout.split("\n").filter(Boolean).sort();
    if (listed.status !== 0 || names.join("\n") !== [...BACKUP_FILES].sort().join("\n")) {
      throw new Error("decrypt: the container does not hold exactly the five backup files");
    }
    const out = join(work, "out");
    await mkdir(out);
    await waitExit(spawn("tar", ["-xf", plain, "-C", out]), "tar -x");
    await rename(out, destDir);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

type OffsiteVersion = { versionId: string; size: number; isLatest: boolean };
type PutMeta = { size: number; sha256: string; stamp: string };
/** The depot port: the S3 adapter below, a fake in tests. */
export type OffsiteStore = {
  put(key: string, file: string, meta: PutMeta): Promise<{ versionId?: string }>;
  listVersions(key: string): Promise<OffsiteVersion[]>;
};
export type OffsiteRecord = {
  bucket: string;
  key: string;
  versionId: string;
  size: number;
  sha256: string;
};

/** B4: the restore side's port, used with a read-only key; the S3 adapter below, a fake in tests. */
export type OffsiteReader = {
  /** The current version without `versionId`. `sha256` and `stamp` are server-written metadata. */
  head(
    key: string,
    versionId?: string,
  ): Promise<{ versionId: string; size: number; sha256?: string; stamp?: string }>;
  download(key: string, versionId: string, file: string): Promise<void>;
};

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(
    createReadStream(file),
    new Transform({
      transform(chunk, _enc, done) {
        hash.update(chunk);
        done();
      },
    }),
  );
  return hash.digest("hex");
}

/**
 * Uploads the container and proves it from the version listing (size and versionId, current),
 * then records `OFFSITE-SHA256SUMS` (`shasum -a 256 -c` compatible, K1) and `<stamp>.offsite.json`.
 * Nothing is recorded unless the listing confirms the upload.
 */
export async function uploadBackup(opts: {
  store: OffsiteStore;
  file: string;
  stamp: string;
  backupsDir: string;
  bucket: string;
}): Promise<OffsiteRecord> {
  const { size } = await stat(opts.file);
  const sha256 = await sha256File(opts.file);
  const { versionId } = await opts.store.put(OBJECT_KEY, opts.file, {
    size,
    sha256,
    stamp: opts.stamp,
  });
  if (!versionId) throw new Error("upload: the depot returned no versionId (versioning off?)");
  const found = (await opts.store.listVersions(OBJECT_KEY)).find((v) => v.versionId === versionId);
  if (!found) throw new Error(`upload: version ${versionId} is not in the listing`);
  if (!found.isLatest) throw new Error(`upload: version ${versionId} is not the current version`);
  if (found.size !== size) {
    throw new Error(`upload: listed size ${found.size} differs from ${size} bytes sent`);
  }
  const rec: OffsiteRecord = { bucket: opts.bucket, key: OBJECT_KEY, versionId, size, sha256 };
  await writeFile(
    join(opts.backupsDir, `${opts.stamp}.offsite.json`),
    `${JSON.stringify(rec, null, 2)}\n`,
    { flag: "wx" },
  );
  await appendFile(
    join(opts.backupsDir, "OFFSITE-SHA256SUMS"),
    `${sha256}  ${opts.stamp}.tar.age\n`,
  );
  return rec;
}

export type S3Config = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

/** Endpoint and region come only from configuration; no checksum header the depot may not know. */
export function s3Client(cfg: S3Config): S3Client {
  return new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
}

/** The S3 adapter: PUT signs the body's SHA-256 (SigV4) and sends no Object Lock header (B15). */
export function s3Store(cfg: S3Config, client: S3Client = s3Client(cfg)): OffsiteStore {
  return {
    async put(key, file, meta) {
      const cmd = new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: createReadStream(file),
        ContentLength: meta.size,
        ContentType: "application/octet-stream",
        Metadata: { sha256: meta.sha256, stamp: meta.stamp },
      });
      cmd.middlewareStack.add(
        (next) => (args) => {
          const req = args.request as { headers?: Record<string, string> };
          if (req.headers) req.headers["x-amz-content-sha256"] = meta.sha256;
          return next(args);
        },
        { step: "build", name: "signedBodySha256" },
      );
      const out = await client.send(cmd);
      return { versionId: out.VersionId };
    },
    async listVersions(key) {
      const out = await client.send(
        new ListObjectVersionsCommand({ Bucket: cfg.bucket, Prefix: key }),
      );
      if (out.IsTruncated) throw new Error("upload: version listing is truncated");
      return (out.Versions ?? [])
        .filter((v) => v.Key === key)
        .map((v) => ({
          versionId: v.VersionId ?? "",
          size: v.Size ?? -1,
          isLatest: v.IsLatest === true,
        }));
    },
  };
}

/** B4: the read-only restore key; set in a shell or a CI container, never in .env. */
const RESTORE_S3_NAMES = [
  "RESTORE_S3_ENDPOINT",
  "RESTORE_S3_REGION",
  "RESTORE_S3_BUCKET",
  "RESTORE_S3_ACCESS_KEY_ID",
  "RESTORE_S3_SECRET_ACCESS_KEY",
] as const;

/** The reader from RESTORE_S3_*, or the missing names (never a value). */
export function restoreReaderFromEnv(
  env: Record<string, string | undefined>,
): { reader: OffsiteReader; missing: [] } | { reader: null; missing: string[] } {
  const missing = RESTORE_S3_NAMES.filter((n) => !env[n]);
  if (missing.length > 0) return { reader: null, missing };
  const v = env as Record<(typeof RESTORE_S3_NAMES)[number], string>;
  const reader = s3Reader({
    endpoint: v.RESTORE_S3_ENDPOINT,
    region: v.RESTORE_S3_REGION,
    bucket: v.RESTORE_S3_BUCKET,
    accessKeyId: v.RESTORE_S3_ACCESS_KEY_ID,
    secretAccessKey: v.RESTORE_S3_SECRET_ACCESS_KEY,
  });
  return { reader, missing: [] };
}

/** B4: HEAD then GET of one version; the version HEAD named is the one downloaded. */
export function s3Reader(cfg: S3Config, client: S3Client = s3Client(cfg)): OffsiteReader {
  return {
    async head(key, versionId) {
      const out = await client.send(
        new HeadObjectCommand({ Bucket: cfg.bucket, Key: key, VersionId: versionId }),
      );
      if (!out.VersionId) throw new Error("restore: the depot returned no versionId");
      return {
        versionId: out.VersionId,
        size: out.ContentLength ?? -1,
        sha256: out.Metadata?.sha256,
        stamp: out.Metadata?.stamp,
      };
    },
    async download(key, versionId, file) {
      const out = await client.send(
        new GetObjectCommand({ Bucket: cfg.bucket, Key: key, VersionId: versionId }),
      );
      if (!(out.Body instanceof Readable)) throw new Error("restore: the depot sent no body");
      await pipeline(out.Body, createWriteStream(file, { flags: "wx" }));
    },
  };
}

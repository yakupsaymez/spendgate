// In-network off-site checks (Slice 22 C7 part 3), run by `compose run offsite-check` in a clean ops
// container: /app holds the bundle and its node_modules, no backups volume is mounted (B4).
//   AC22.2  the current version is age ciphertext; its sha256 is the OFFSITE-SHA256SUMS line
//   AC22.5  dist-server/restore-check.mjs runs the six restore steps with the reader key
//   AC22.9  a failing run (wrong writer secret) leaves the current version as it was
//   AC22.4  after a hide (delete by name) the version still downloads; deleting a version and
//           changing lifecycle, lock, retention or versioning are refused to the writer (B5)
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectVersionsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketVersioningCommand,
  PutObjectLockConfigurationCommand,
  PutObjectRetentionCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { runOnce } from "./dist-server/ops-run.mjs";

const E = process.env;
const KEY = "spendgate/backup.tar.age";
const Bucket = E.RESTORE_S3_BUCKET;
const s3 = (accessKeyId, secretAccessKey) =>
  new S3Client({
    endpoint: E.RESTORE_S3_ENDPOINT,
    region: E.RESTORE_S3_REGION,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId, secretAccessKey },
  });
const reader = s3(E.RESTORE_S3_ACCESS_KEY_ID, E.RESTORE_S3_SECRET_ACCESS_KEY);
const writer = s3("smoke-writer", E.SMOKE_WRITER_SECRET);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const ok = (msg) => console.log(`smoke-offsite: ${msg}`);

async function get(VersionId) {
  const out = await reader.send(new GetObjectCommand({ Bucket, Key: KEY, VersionId }));
  return Buffer.from(await out.Body.transformToByteArray());
}
async function versions() {
  const out = await writer.send(new ListObjectVersionsCommand({ Bucket, Prefix: KEY }));
  return (out.Versions ?? []).filter((v) => v.Key === KEY);
}
// MinIO checks Object Lock before the policy; a locked version's refusal is a refusal too (the
// invariant is that the version survives, checked at the end; AC22.4 is not tied to the message).
const WORM = /Object is WORM protected/;
async function refused(label, send, { locked = false } = {}) {
  try {
    await send();
  } catch (err) {
    if (err.$metadata?.httpStatusCode === 403) return ok(`${label} refused (${err.name})`);
    if (locked && WORM.test(err.message)) return ok(`${label} refused (Object Lock)`);
    const status = err.$metadata?.httpStatusCode;
    throw new Error(`${label} failed for another reason: ${status} ${err.name}: ${err.message}`);
  }
  throw new Error(`${label} was allowed to the writer`);
}

const current = E.SMOKE_OFFSITE_VERSION;
const before = await versions();
if (before.find((v) => v.IsLatest)?.VersionId !== current) {
  throw new Error("the uploaded version is not the current one");
}
const bytes = await get(current);
if (!bytes.subarray(0, 22).equals(Buffer.from("age-encryption.org/v1\n"))) {
  throw new Error("the stored object is not age ciphertext");
}
ok("AC22.2 the stored object is age ciphertext");
if (sha256(bytes) !== E.SMOKE_OFFSITE_SHA256) throw new Error("sha256 differs from the summary");
ok("AC22.4 the download matches its OFFSITE-SHA256SUMS line");

const check = spawnSync("node", ["dist-server/restore-check.mjs"], {
  env: { ...E, RESTORE_VERSION_ID: current },
  stdio: "inherit",
});
if (check.status !== 0) throw new Error(`restore-check exited ${check.status}`);
ok("AC22.5 restore-check passed its six steps in a clean container");

const work = mkdtempSync(join(tmpdir(), "offsite-fail-"));
const failed = await runOnce(
  {
    DATABASE_URL: E.DATABASE_URL,
    FILE_STORAGE_DIR: "/app/var/storage",
    BACKUP_OUT_DIR: join(work, "backups"),
    OPS_STATE_DIR: join(work, "state"),
    BACKUP_LOCK_WAIT_SEC: "120",
    BACKUP_S3_ENDPOINT: E.RESTORE_S3_ENDPOINT,
    BACKUP_S3_REGION: E.RESTORE_S3_REGION,
    BACKUP_S3_BUCKET: Bucket,
    BACKUP_S3_ACCESS_KEY_ID: "smoke-writer",
    BACKUP_S3_SECRET_ACCESS_KEY: "not-the-writer-secret",
    BACKUP_AGE_RECIPIENT: await identityToRecipient(await generateX25519Identity()),
  },
  { now: () => new Date() },
);
if (failed.status !== "failed" || failed.reason !== "upload_failed") {
  throw new Error(`the forced failure ended ${failed.status}/${failed.reason}`);
}
const after = await versions();
if (after.length !== before.length || after.find((v) => v.IsLatest)?.VersionId !== current) {
  throw new Error("a failed run changed the current version");
}
ok("AC22.9 a failed run left the current version as it was");

await writer.send(new DeleteObjectCommand({ Bucket, Key: KEY }));
if (sha256(await get(current)) !== E.SMOKE_OFFSITE_SHA256) throw new Error("hidden version lost");
ok("AC22.4 after a delete by name the version still downloads by versionId");
await refused(
  "delete of a version",
  () => writer.send(new DeleteObjectCommand({ Bucket, Key: KEY, VersionId: current })),
  { locked: true },
);
await refused("lifecycle change", () =>
  writer.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket,
      LifecycleConfiguration: {
        Rules: [{ ID: "x", Status: "Enabled", Filter: { Prefix: "" }, Expiration: { Days: 1 } }],
      },
    }),
  ),
);
await refused("Object Lock change", () =>
  writer.send(
    new PutObjectLockConfigurationCommand({
      Bucket,
      ObjectLockConfiguration: { ObjectLockEnabled: "Enabled" },
    }),
  ),
);
await refused(
  "retention shortening",
  () =>
    writer.send(
      new PutObjectRetentionCommand({
        Bucket,
        Key: KEY,
        VersionId: current,
        Retention: { Mode: "GOVERNANCE", RetainUntilDate: new Date(Date.now() + 60_000) },
      }),
    ),
  { locked: true },
);
await refused("versioning suspension", () =>
  writer.send(
    new PutBucketVersioningCommand({ Bucket, VersioningConfiguration: { Status: "Suspended" } }),
  ),
);
if (sha256(await get(current)) !== E.SMOKE_OFFSITE_SHA256) throw new Error("version lost");
ok("OK");

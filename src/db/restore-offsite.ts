import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { describeError } from "../server/log-safe";
import { OBJECT_KEY, s3Reader } from "./offsite";
import { checkMeta } from "./restore-check";

/**
 * B4: the download half of scripts/restore-offsite.sh, on the person's machine (tsx only, never in
 * the image). The read-only restore key comes from the shell (RESTORE_S3_*), never from .env; it
 * is never printed. Writes `<dir>/<stamp>.tar.age` once size and sha256 match the server-written
 * metadata, and prints the stamp alone on stdout.
 */
const NAMES = [
  "RESTORE_S3_ENDPOINT",
  "RESTORE_S3_REGION",
  "RESTORE_S3_BUCKET",
  "RESTORE_S3_ACCESS_KEY_ID",
  "RESTORE_S3_SECRET_ACCESS_KEY",
] as const;

async function main(args: string[]): Promise<number> {
  const [dir, versionId] = args;
  if (!dir || args.length > 2) {
    console.error("usage: restore-offsite <out-dir> [version-id]");
    return 2;
  }
  const missing = NAMES.filter((n) => !process.env[n]);
  if (missing.length > 0) {
    console.error(`restore-offsite: set in this shell, not in .env: ${missing.join(", ")}`);
    return 2;
  }
  const env = process.env as Record<(typeof NAMES)[number], string>;
  const reader = s3Reader({
    endpoint: env.RESTORE_S3_ENDPOINT,
    region: env.RESTORE_S3_REGION,
    bucket: env.RESTORE_S3_BUCKET,
    accessKeyId: env.RESTORE_S3_ACCESS_KEY_ID,
    secretAccessKey: env.RESTORE_S3_SECRET_ACCESS_KEY,
  });
  await mkdir(dir, { recursive: true });
  const work = await mkdtemp(join(dir, ".download-"));
  try {
    const file = join(work, "backup.tar.age");
    const head = await reader.head(OBJECT_KEY, versionId);
    await reader.download(OBJECT_KEY, head.versionId, file);
    const stamp = await checkMeta(head, file);
    await rename(file, join(dir, `${stamp}.tar.age`));
    console.error(`restore-offsite: version ${head.versionId}, size and sha256 match its metadata`);
    console.log(stamp);
    return 0;
  } catch (err) {
    console.error(`restore-offsite: download failed: ${describeError(err)}`);
    return 1;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main(process.argv.slice(2));
}

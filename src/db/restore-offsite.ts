import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { describeError } from "../server/log-safe";
import { restoreReaderFromEnv } from "./offsite-reader";
import { checkMeta } from "./restore-check";

/**
 * B4: the download half of scripts/restore-offsite.sh, on the person's machine (tsx only, never in
 * the image). The read-only restore key comes from the shell (RESTORE_S3_*), never from .env; it
 * is never printed. The object is RESTORE_S3_OBJECT_KEY (restore-offsite.sh --key), production's
 * name by default. Writes `<dir>/<stamp>.tar.age` once size and sha256 match the server-written
 * metadata, and prints the stamp alone on stdout.
 */
async function main(args: string[]): Promise<number> {
  const [dir, versionId] = args;
  if (!dir || args.length > 2) {
    console.error("usage: restore-offsite <out-dir> [version-id]");
    return 2;
  }
  const restore = restoreReaderFromEnv(process.env);
  if (!restore.reader) {
    const names = restore.missing.join(", ");
    console.error(`restore-offsite: set (valid) in this shell, not in .env: ${names}`);
    return 2;
  }
  const { reader, key } = restore;
  await mkdir(dir, { recursive: true });
  const work = await mkdtemp(join(dir, ".download-"));
  try {
    const file = join(work, "backup.tar.age");
    const head = await reader.head(key, versionId);
    await reader.download(key, head.versionId, file);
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

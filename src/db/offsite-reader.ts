import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand, HeadObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { isObjectKey, OBJECT_KEY, type S3Config, s3Client } from "./offsite";

/**
 * B4 (ADR-0015 §4): the restore side of the off-site store, used with a read-only key by
 * restore-offsite and restore-check. Split out of offsite.ts (350-line cap, review 3).
 */

/** B4: the restore side's port, used with a read-only key; the S3 adapter below, a fake in tests. */
export type OffsiteReader = {
  /** The current version without `versionId`. `sha256` and `stamp` are server-written metadata. */
  head(
    key: string,
    versionId?: string,
  ): Promise<{ versionId: string; size: number; sha256?: string; stamp?: string }>;
  download(key: string, versionId: string, file: string): Promise<void>;
};

/** B4: the read-only restore key; set in a shell or a CI container, never in .env. */
const RESTORE_S3_NAMES = [
  "RESTORE_S3_ENDPOINT",
  "RESTORE_S3_REGION",
  "RESTORE_S3_BUCKET",
  "RESTORE_S3_ACCESS_KEY_ID",
  "RESTORE_S3_SECRET_ACCESS_KEY",
] as const;

/**
 * The reader from RESTORE_S3_*, or the missing or invalid names (never a value). The object is
 * RESTORE_S3_OBJECT_KEY, production's name when unset or empty (review 3).
 */
export function restoreReaderFromEnv(
  env: Record<string, string | undefined>,
): { reader: OffsiteReader; key: string; missing: [] } | { reader: null; missing: string[] } {
  const missing: string[] = RESTORE_S3_NAMES.filter((n) => !env[n]);
  const key = env.RESTORE_S3_OBJECT_KEY || OBJECT_KEY;
  if (!isObjectKey(key)) missing.push("RESTORE_S3_OBJECT_KEY");
  if (missing.length > 0) return { reader: null, missing };
  const v = env as Record<(typeof RESTORE_S3_NAMES)[number], string>;
  const reader = s3Reader({
    endpoint: v.RESTORE_S3_ENDPOINT,
    region: v.RESTORE_S3_REGION,
    bucket: v.RESTORE_S3_BUCKET,
    accessKeyId: v.RESTORE_S3_ACCESS_KEY_ID,
    secretAccessKey: v.RESTORE_S3_SECRET_ACCESS_KEY,
  });
  return { reader, key, missing: [] };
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

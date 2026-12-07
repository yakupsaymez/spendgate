import { z } from "zod";

const INTEGER = /^-?\d+$/;

/**
 * ADR-0007: written by scripts/backup.sh right after pg_dump and covered by SHA256SUMS; a restore
 * is verified against it. Sums are integer minor units as strings (bigint-safe, no floats).
 */
export const backupManifestSchema = z.object({
  version: z.literal(1),
  database: z.string(),
  /** `schema.table` → row count; `public.sessions` is left out (purged and expiring by design). */
  tables: z.record(z.string(), z.number().int().nonnegative()),
  /** envelope id → SUM(ledger_entries.amount_minor), the envelope's net_ledger_minor. */
  envelopes: z.record(z.string(), z.string().regex(INTEGER)),
  /** Every referenced stored file: `documents.file_storage_key` + `file_sha256`. */
  blobs: z.array(z.object({ key: z.string(), sha256: z.string() })),
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;

import type { BackupManifest } from "../contracts/backup-manifest";

/** backup-manifest `write`: the manifest is written, but the backup is INCOMPLETE. */
export const INCOMPLETE_EXIT_CODE = 3;

export type RestoreProblem = {
  kind: "ROW_COUNT" | "LEDGER" | "BLOB_RECORD" | "MISSING_BLOB" | "HASH_MISMATCH";
  detail: string;
};

function diffRecords<V>(
  kind: RestoreProblem["kind"],
  expected: Record<string, V>,
  actual: Record<string, V>,
): RestoreProblem[] {
  const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
  return keys
    .filter((k) => expected[k] !== actual[k])
    .map((k) => ({
      kind,
      detail: `${k}: expected ${expected[k] ?? "none"}, got ${actual[k] ?? "none"}`,
    }));
}

/** AC12.3: what the restored database says, compared with what the backup recorded. */
export function compareManifests(
  expected: BackupManifest,
  actual: BackupManifest,
): RestoreProblem[] {
  const blobs = (m: BackupManifest) => Object.fromEntries(m.blobs.map((b) => [b.key, b.sha256]));
  return [
    ...diffRecords("ROW_COUNT", expected.tables, actual.tables),
    ...diffRecords("LEDGER", expected.envelopes, actual.envelopes),
    ...diffRecords("BLOB_RECORD", blobs(expected), blobs(actual)),
  ];
}

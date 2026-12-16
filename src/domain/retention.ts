import type { DocumentStatus, QuarantineReason } from "../contracts/documents";

/**
 * ADR-0013 §5 (AC20.4): the retention job only marks. A row is eligible while its file is stored
 * and unmarked and it is DISCARDED or QUARANTINED (PARSE_FAILED). The clock starts at the audit
 * event that put it there (`DISCARDED`, or `QUARANTINED` for PARSE_FAILED); a row without that
 * event is never marked (fail-safe) and is reported as NO_EVENT.
 */
export type RetentionRow = {
  status: DocumentStatus;
  quarantineReason: QuarantineReason | null;
  fileStorageKey: string | null;
  filePurgedAt: Date | null;
  /** created_at of the starting audit event; null when the event is missing. */
  since: Date | null;
};

export type RetentionVerdict = "DUE" | "NOT_YET" | "NO_EVENT" | "NOT_ELIGIBLE";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const retentionEligible = (r: Omit<RetentionRow, "since">): boolean =>
  r.fileStorageKey !== null &&
  r.filePurgedAt === null &&
  (r.status === "DISCARDED" ||
    (r.status === "QUARANTINED" && r.quarantineReason === "PARSE_FAILED"));

/** The audit event whose time starts the retention clock for an eligible status. */
export const retentionStartEvent = (status: DocumentStatus): "DISCARDED" | "QUARANTINED" =>
  status === "DISCARDED" ? "DISCARDED" : "QUARANTINED";

export function retentionVerdict(r: RetentionRow, now: Date, days: number): RetentionVerdict {
  if (!retentionEligible(r)) return "NOT_ELIGIBLE";
  if (r.since === null) return "NO_EVENT";
  return now.getTime() - r.since.getTime() >= days * DAY_MS ? "DUE" : "NOT_YET";
}

/** ADR-0013 §6: `ab/<sha256>` with `ab` the hash's first two hex digits; anything else is skipped. */
export function blobSha(dir: string, file: string): string | null {
  return /^[0-9a-f]{2}$/.test(dir) && /^[0-9a-f]{64}$/.test(file) && file.startsWith(dir)
    ? file
    : null;
}

/** AC20.5 grace policy. Not a race guard: an existing file's mtime is never refreshed. */
export const pastGrace = (mtime: Date, now: Date, graceHours: number): boolean =>
  now.getTime() - mtime.getTime() >= graceHours * HOUR_MS;

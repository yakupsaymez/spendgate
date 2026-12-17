import { readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { auditEvents, documents } from "../db/schema";
import {
  blobSha,
  pastGrace,
  type RetentionRow,
  retentionStartEvent,
  retentionVerdict,
} from "../domain/retention";
import type { Tx } from "./document-store";
import { lockStoredFile } from "./file-lock";

export type MarkReport = {
  apply: boolean;
  candidates: number;
  due: string[];
  notYet: number;
  /** ADR-0013 §5 fail-safe: eligible rows with no starting audit event; never marked. */
  noEvent: string[];
  marked: number;
};

type Querier = Db | Tx;

/** Eligible rows with the time of their starting audit event (latest of its kind). */
async function candidates(q: Querier, id?: string): Promise<(RetentionRow & { id: string })[]> {
  // Qualified by hand: inside the subquery an unqualified "id" would be audit_events.id.
  const since = sql<Date | null>`(SELECT max(a.created_at) FROM ${auditEvents} a
    WHERE a.document_id = "documents"."id"
      AND a.event::text = CASE WHEN "documents"."status" = 'DISCARDED'
        THEN 'DISCARDED' ELSE 'QUARANTINED' END)`.mapWith((v) => (v ? new Date(v) : null));
  const query = q
    .select({
      id: documents.id,
      status: documents.status,
      quarantineReason: documents.quarantineReason,
      fileStorageKey: documents.fileStorageKey,
      filePurgedAt: documents.filePurgedAt,
      since,
    })
    .from(documents)
    .where(
      and(
        isNotNull(documents.fileStorageKey),
        isNull(documents.filePurgedAt),
        or(
          eq(documents.status, "DISCARDED"),
          and(eq(documents.status, "QUARANTINED"), eq(documents.quarantineReason, "PARSE_FAILED")),
        ),
        id === undefined ? undefined : eq(documents.id, id),
      ),
    )
    .orderBy(documents.createdAt);
  return id === undefined ? query : query.for("update");
}

/**
 * AC20.4: marks only. Dry run (default) writes nothing. With `apply` each due row is re-read
 * under `FOR UPDATE` and marked with a SYSTEM `FILE_PURGE_MARKED` event in one transaction.
 */
export async function markExpiredFiles(
  db: Db,
  opts: { now: Date; days: number; apply: boolean },
): Promise<MarkReport> {
  const rows = await candidates(db);
  const verdicts = rows.map((r) => ({ r, v: retentionVerdict(r, opts.now, opts.days) }));
  const report: MarkReport = {
    apply: opts.apply,
    candidates: rows.length,
    due: verdicts.filter((x) => x.v === "DUE").map((x) => x.r.id),
    notYet: verdicts.filter((x) => x.v === "NOT_YET").length,
    noEvent: verdicts.filter((x) => x.v === "NO_EVENT").map((x) => x.r.id),
    marked: 0,
  };
  if (!opts.apply) return report;
  for (const id of report.due) {
    const marked = await db.transaction(async (tx) => {
      const [row] = await candidates(tx, id);
      if (!row || retentionVerdict(row, opts.now, opts.days) !== "DUE") return false;
      await tx.update(documents).set({ filePurgedAt: opts.now }).where(eq(documents.id, id));
      await tx.insert(auditEvents).values({
        documentId: id,
        actorId: null,
        event: "FILE_PURGE_MARKED",
        before: { status: row.status, startEvent: retentionStartEvent(row.status) },
        after: { filePurgedAt: opts.now.toISOString(), retentionDays: opts.days },
      });
      return true;
    });
    if (marked) report.marked += 1;
  }
  return report;
}

export type CleanReport = {
  apply: boolean;
  files: number;
  referenced: number;
  /** Unreferenced but younger than the grace period (AC20.5 policy, not a race guard). */
  young: number;
  orphans: string[];
  deleted: number;
  /** `.tmp/` and anything not shaped `ab/<sha256>`: never touched. */
  skipped: string[];
};

/** A file is referenced while any row that is not marked points at it (ADR-0013 §6). */
async function referenced(q: Querier, key: string): Promise<boolean> {
  const [row] = await q
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.fileStorageKey, key), isNull(documents.filePurgedAt)))
    .limit(1);
  return row !== undefined;
}

async function listStore(root: string): Promise<{ keys: string[]; skipped: string[] }> {
  const keys: string[] = [];
  const skipped: string[] = [];
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[0-9a-f]{2}$/.test(dir.name)) {
      skipped.push(dir.name);
      continue;
    }
    for (const file of await readdir(join(root, dir.name), { withFileTypes: true })) {
      const sha = file.isFile() ? blobSha(dir.name, file.name) : null;
      if (sha) keys.push(`${dir.name}/${sha}`);
      else skipped.push(`${dir.name}/${file.name}`);
    }
  }
  return { keys: keys.sort(), skipped: skipped.sort() };
}

/**
 * AC20.5/AC20.6: deletes only files no unmarked row points at. The check and the unlink run
 * under the same lock upload takes before it writes (`lockStoredFile`), so a concurrent upload of
 * the same bytes either commits its row first (file kept) or rewrites the file after the delete.
 */
export async function cleanOrphanFiles(
  db: Db,
  opts: {
    root: string;
    now: Date;
    graceHours: number;
    apply: boolean;
    /** ADR-0015 §2: throws when the ops lock is gone; called right before every delete. */
    beforeDelete?: () => Promise<void>;
  },
): Promise<CleanReport> {
  const { keys, skipped } = await listStore(opts.root);
  const report: CleanReport = {
    apply: opts.apply,
    files: keys.length,
    referenced: 0,
    young: 0,
    orphans: [],
    deleted: 0,
    skipped,
  };
  for (const key of keys) {
    const path = join(opts.root, key);
    const sha = key.slice(3);
    const outcome = await db.transaction(async (tx) => {
      if (opts.apply) await lockStoredFile(tx, sha);
      if (await referenced(tx, key)) return "REFERENCED" as const;
      const info = await stat(path).catch(() => null);
      if (!info) return "GONE" as const;
      if (!pastGrace(info.mtime, opts.now, opts.graceHours)) return "YOUNG" as const;
      if (opts.apply) {
        await opts.beforeDelete?.();
        await unlink(path);
      }
      return "ORPHAN" as const;
    });
    if (outcome === "REFERENCED") report.referenced += 1;
    else if (outcome === "YOUNG") report.young += 1;
    else if (outcome === "ORPHAN") {
      report.orphans.push(key);
      if (opts.apply) report.deleted += 1;
    }
  }
  return report;
}

/**
 * AC12.4 / ADR-0006 decision 1: does the database match this build's migrations? Pure; the shell
 * (src/db/migration-gate.ts) reads the journal, the .sql hashes and `drizzle.__drizzle_migrations`.
 *
 * drizzle-orm 0.45 applies an entry only when `entry.when > max(created_at)` and never compares
 * hashes (pg-core/dialect.js). The gate mirrors that rule and adds the checks drizzle skips.
 */
export type JournalMigration = { tag: string; when: number; hash: string };
export type AppliedMigration = { hash: string; createdAt: number };

export type MigrationDrift = {
  /** Not applied and newer than every applied row: `db:migrate` will apply them. */
  pending: string[];
  /** Not applied but older than an applied row: `db:migrate` will never apply them. */
  gaps: string[];
  /** Applied under the same timestamp, but the file changed afterwards (ADR-0006 decision 4). */
  modified: string[];
  /** Applied rows the journal does not know: the database is ahead of this build. */
  unknown: AppliedMigration[];
};

export function classifyMigrations(
  journal: readonly JournalMigration[],
  applied: readonly AppliedMigration[],
): MigrationDrift {
  const byCreatedAt = new Map(applied.map((row) => [row.createdAt, row]));
  const newest = applied.reduce(
    (max, row) => Math.max(max, row.createdAt),
    Number.NEGATIVE_INFINITY,
  );
  const drift: MigrationDrift = { pending: [], gaps: [], modified: [], unknown: [] };
  for (const entry of journal) {
    const row = byCreatedAt.get(entry.when);
    if (row) {
      if (row.hash !== entry.hash) drift.modified.push(entry.tag);
    } else if (entry.when > newest) {
      drift.pending.push(entry.tag);
    } else {
      drift.gaps.push(entry.tag);
    }
  }
  const known = new Set(journal.map((entry) => entry.when));
  drift.unknown = applied.filter((row) => !known.has(row.createdAt));
  return drift;
}

export const inSync = (d: MigrationDrift): boolean =>
  d.pending.length + d.gaps.length + d.modified.length + d.unknown.length === 0;

/** One line per problem kind; names come from the journal tags. */
export function describeDrift(d: MigrationDrift, database: string): string {
  const lines = [
    `SpendGate refuses to start: database "${database}" does not match this build's migrations (AC12.4, ADR-0006).`,
  ];
  if (d.pending.length > 0) {
    lines.push(
      `  pending (apply with \`npm run db:migrate\` or the compose \`migrate\` service): ${d.pending.join(", ")}`,
    );
  }
  if (d.gaps.length > 0) {
    lines.push(
      `  skipped gap: db:migrate will NOT apply these (older than the newest applied migration); fix with a new migration: ${d.gaps.join(", ")}`,
    );
  }
  if (d.modified.length > 0) {
    lines.push(
      `  modified after apply (ADR-0006 decision 4): restore the applied file and fix with a new migration: ${d.modified.join(", ")}`,
    );
  }
  if (d.unknown.length > 0) {
    const rows = d.unknown.map((r) => `created_at=${r.createdAt} hash=${r.hash.slice(0, 12)}`);
    lines.push(
      `  unknown in database: this build is older than the database; deploy the matching build: ${rows.join(", ")}`,
    );
  }
  return lines.join("\n");
}

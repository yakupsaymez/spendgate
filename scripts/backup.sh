#!/usr/bin/env bash
# Day 18 backup, extended in Slice 12 (ADR-0007): one run writes a full database dump, the restore
# manifest, the uploaded-file store archive, a verified git bundle and GitHub issue/PR JSON
# exports, plus a SHA256SUMS file with relative names. The database is only read.
# Usage: bash scripts/backup.sh [DATABASE_URL] [OUT_ROOT] [STORAGE_DIR]
#   STORAGE_DIR defaults to $BACKUP_STORAGE_DIR, else var/storage/<database name> (blob-store rule).
#   PG_DUMP_CMD replaces `pg_dump <DATABASE_URL>`, e.g. the container's own PostgreSQL 18 client:
#   PG_DUMP_CMD="docker compose exec -T postgres pg_dump -U spendgate -d spendgate"
#   DATABASE_URL must still reach the same database from this machine (it feeds manifest.json).
# Bash 3.2 compatible (macOS /bin/bash): no associative arrays, mapfile or ${var,,}.
set -euo pipefail

DB_URL="${1:-${DATABASE_URL:-postgres://localhost:5432/spendgate_dev}}"
OUT_ROOT="${2:-backups}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
STAMP="$(date -u '+%Y%m%dT%H%M%SZ')"
OUT_DIR="$OUT_ROOT/$STAMP"

fail() {
  echo "backup: $*" >&2
  exit 1
}

for tool in pg_dump pg_restore git gh shasum tar npx; do
  command -v "$tool" >/dev/null 2>&1 || fail "missing required tool: $tool"
done

DB_NAME="${DB_URL##*/}"
DB_NAME="${DB_NAME%%\?*}"
STORAGE_DIR="${3:-${BACKUP_STORAGE_DIR:-var/storage/$DB_NAME}}"
[ -d "$STORAGE_DIR" ] || fail "file store not found: $STORAGE_DIR"
STORAGE_DIR="$(cd "$STORAGE_DIR" && pwd)"

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

# (a) Full database: no schema filter, so the drizzle.__drizzle_migrations history, partial unique
# indexes, CHECK constraints and append-only triggers all travel with the data.
if [ -n "${PG_DUMP_CMD:-}" ]; then
  read -r -a DUMP <<<"$PG_DUMP_CMD"
else
  DUMP=(pg_dump "$DB_URL")
fi
"${DUMP[@]}" --format=custom --no-owner --no-privileges >"$OUT_DIR/db.dump" ||
  fail "pg_dump failed"
TOC="$(pg_restore --list "$OUT_DIR/db.dump")"
for entry in \
  "SCHEMA - drizzle" \
  "TABLE drizzle __drizzle_migrations" \
  "TABLE DATA drizzle __drizzle_migrations" \
  "TRIGGER public ledger_entries ledger_entries_append_only" \
  "TRIGGER public audit_events audit_events_append_only" \
  "FUNCTION public reject_append_only_mutation"; do
  printf '%s\n' "$TOC" | grep -q -- "$entry" || fail "dump is missing: $entry"
done

# (b) Restore criteria right after the dump: row counts per table (sessions excluded), each
# envelope's net_ledger_minor, every file_storage_key + file_sha256. Refused if the live store is
# already missing or corrupting a recorded file. Take backups while the app is quiet: a write
# between dump and manifest makes the drill fail (never pass) on the difference.
(cd "$REPO_ROOT" && npx tsx src/db/backup-manifest.ts write "$DB_URL" "$STORAGE_DIR") \
  >"$OUT_DIR/manifest.json" || fail "manifest failed"

# (c) The content-addressed file store (`ab/<sha256>`), without in-flight `.tmp/` writes.
tar -C "$STORAGE_DIR" --exclude='.tmp' -czf "$OUT_DIR/files.tar.gz" . || fail "file archive failed"
STORED="$(find "$STORAGE_DIR" -type f -not -path '*/.tmp/*' | wc -l | tr -d ' ')"
ARCHIVED="$(tar -tzf "$OUT_DIR/files.tar.gz" | grep -cv '/$' || true)"
[ "$STORED" = "$ARCHIVED" ] || fail "file archive has $ARCHIVED files, store has $STORED"

# (d) Every ref of the repository, verified before it counts as a backup.
git -C "$REPO_ROOT" bundle create "$OUT_DIR/repo.bundle" --all 2>&1 | sed 's/^/git: /' >&2
git -C "$REPO_ROOT" bundle verify "$OUT_DIR/repo.bundle" >/dev/null 2>&1 ||
  fail "git bundle verify failed"

# (e) Open and closed issues and pull requests.
export GH_PAGER=cat
(cd "$REPO_ROOT" && gh issue list --state all --limit 1000 \
  --json number,title,body,state,labels,author,assignees,comments,createdAt,updatedAt,closedAt,url) \
  >"$OUT_DIR/issues.json" || fail "gh issue export failed"
(cd "$REPO_ROOT" && gh pr list --state all --limit 1000 \
  --json number,title,body,state,labels,author,comments,reviews,headRefName,baseRefName,createdAt,updatedAt,closedAt,mergedAt,mergeCommit,url) \
  >"$OUT_DIR/prs.json" || fail "gh pr export failed"

# Relative names keep the checksums valid wherever the directory is moved.
(
  cd "$OUT_DIR"
  shasum -a 256 db.dump manifest.json files.tar.gz repo.bundle issues.json prs.json >SHA256SUMS
  shasum -a 256 -c SHA256SUMS >&2
)

echo "backup: wrote $OUT_DIR ($ARCHIVED stored file(s))" >&2
echo "$OUT_DIR"

#!/usr/bin/env bash
# Day 18 backup, extended in Slice 12 (ADR-0007): one run writes a full database dump, the restore
# manifest, the uploaded-file store archive, a verified git bundle and GitHub issue/PR JSON
# exports, plus a SHA256SUMS file with relative names. The database is only read.
# Usage: bash scripts/backup.sh [DATABASE_URL] [OUT_ROOT] [STORAGE_DIR]
#   STORAGE_DIR defaults to $BACKUP_STORAGE_DIR, else var/storage/<database name> (blob-store rule).
#   PG_DUMP_CMD replaces `pg_dump <DATABASE_URL>`, e.g. the container's own PostgreSQL 18 client:
#   PG_DUMP_CMD="docker compose exec -T postgres pg_dump -U spendgate -d spendgate"
#   DATABASE_URL must still reach the same database server from this machine: it holds the ops
#   lock and the snapshot pg_dump reads (ADR-0015 §1), and it feeds manifest.json.
#   Passwords: never in the URL. PGPASSWORD, else POSTGRES_PASSWORD from .env (scripts/pg-env.sh).
#   The scheduled backup (ops service, ADR-0015) takes the same snapshot without git or gh.
# Exit codes: 0 complete; 3 INCOMPLETE (recorded files missing or corrupt in the source store:
#   everything is still written, the broken keys are in manifest.json and INCOMPLETE); 5 a running
#   retention:clean held the ops lock for BACKUP_LOCK_WAIT_SEC; other = failed.
# Bash 3.2 compatible (macOS /bin/bash): no associative arrays, mapfile or ${var,,}.
set -euo pipefail

DB_URL="${1:-${DATABASE_URL:-postgres://localhost:5432/spendgate_dev}}"
OUT_ROOT="${2:-backups}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
# shellcheck source=scripts/pg-env.sh
. "$REPO_ROOT/scripts/pg-env.sh"
reject_password_url "$DB_URL"
load_pgpassword "$REPO_ROOT"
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

# Never reuse a backup directory: two runs in the same second must not mix their files.
mkdir -p "$OUT_ROOT"
mkdir "$OUT_DIR" 2>/dev/null || fail "backup directory already exists: $OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

# (a)-(c) One snapshot (ADR-0015 §1, AC22.1): db.dump (full database, no schema filter, so the
# migration history, partial unique indexes, CHECK constraints and append-only triggers travel
# with the data), manifest.json (row counts with sessions excluded, each envelope's
# net_ledger_minor, every file_storage_key + file_sha256) and files.tar.gz (exactly the manifest's
# files) are all read from the same exported snapshot under the ops lock, so the app may keep
# writing. A recorded file already missing or corrupt in the live store does not stop the backup:
# it is listed in manifest.json and INCOMPLETE, and the run ends with exit code 3. Exit code 5: a
# running retention:clean held the lock for BACKUP_LOCK_WAIT_SEC (default 600); nothing written.
INCOMPLETE=0
SNAPSHOT_STATUS=0
(cd "$REPO_ROOT" && npx tsx src/db/backup-snapshot.ts "$DB_URL" "$STORAGE_DIR" "$OUT_DIR") ||
  SNAPSHOT_STATUS=$?
case "$SNAPSHOT_STATUS" in
  0) ;;
  3) INCOMPLETE=1 ;;
  5) exit 5 ;;
  *) fail "snapshot backup failed" ;;
esac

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
  files="db.dump manifest.json files.tar.gz repo.bundle issues.json prs.json"
  if [ "$INCOMPLETE" = 1 ]; then files="$files INCOMPLETE"; fi
  # shellcheck disable=SC2086
  shasum -a 256 $files >SHA256SUMS
  shasum -a 256 -c SHA256SUMS >&2
)

echo "$OUT_DIR"
if [ "$INCOMPLETE" = 1 ]; then
  echo "backup: INCOMPLETE -> $OUT_DIR (see $OUT_DIR/INCOMPLETE)" >&2
  exit 3
fi
echo "backup: wrote $OUT_DIR" >&2

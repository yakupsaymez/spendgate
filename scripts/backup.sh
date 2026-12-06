#!/usr/bin/env bash
# Day 18 backup: one run writes a full database dump, a verified git bundle and GitHub issue/PR
# JSON exports, plus a SHA256SUMS manifest with relative file names.
# Usage: bash scripts/backup.sh [DATABASE_URL] [OUT_ROOT]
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

for tool in pg_dump pg_restore git gh shasum; do
  command -v "$tool" >/dev/null 2>&1 || fail "missing required tool: $tool"
done

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

# (a) Full database: no schema filter, so the drizzle.__drizzle_migrations history, partial unique
# indexes, CHECK constraints and append-only triggers all travel with the data.
pg_dump --format=custom --no-owner --no-privileges --file="$OUT_DIR/db.dump" "$DB_URL" >&2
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

# (b) Every ref of the repository, verified before it counts as a backup.
git -C "$REPO_ROOT" bundle create "$OUT_DIR/repo.bundle" --all 2>&1 | sed 's/^/git: /' >&2
git -C "$REPO_ROOT" bundle verify "$OUT_DIR/repo.bundle" >/dev/null 2>&1 ||
  fail "git bundle verify failed"

# (c) Open and closed issues and pull requests.
export GH_PAGER=cat
(cd "$REPO_ROOT" && gh issue list --state all --limit 1000 \
  --json number,title,body,state,labels,author,assignees,comments,createdAt,updatedAt,closedAt,url) \
  >"$OUT_DIR/issues.json" || fail "gh issue export failed"
(cd "$REPO_ROOT" && gh pr list --state all --limit 1000 \
  --json number,title,body,state,labels,author,comments,reviews,headRefName,baseRefName,createdAt,updatedAt,closedAt,mergedAt,mergeCommit,url) \
  >"$OUT_DIR/prs.json" || fail "gh pr export failed"

# Relative names keep the manifest valid wherever the directory is moved.
(
  cd "$OUT_DIR"
  shasum -a 256 db.dump repo.bundle issues.json prs.json >SHA256SUMS
  shasum -a 256 -c SHA256SUMS >&2
)

echo "backup: wrote $OUT_DIR" >&2
echo "$OUT_DIR"

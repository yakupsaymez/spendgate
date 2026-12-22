#!/usr/bin/env bash
# Day 18 restore drill, extended in Slice 12 (ADR-0007): database AND uploaded-file store.
#
# Fixture mode (AC12.3):  bash scripts/restore-drill.sh [OUT_ROOT]
#   Builds a representative source database + store through the real app flows, backs it up with
#   scripts/backup.sh, restores into a brand-new empty database and store and proves:
#   Phase A (before any test truncates it): the manifest verifies (row counts, envelope
#     net_ledger_minor, every blob present with its sha256), identical schema, the AC12.4 gate,
#     the built production server's /healthz, and the append-only / currency guards still firing.
#   Phase B: `npm run check` then `npm run test:e2e` pass against the restored database.
#
# Backup mode:  bash scripts/restore-drill.sh --from <backup dir> [--source-url <db url>]
#   Restores an existing backup (e.g. of the compose database) into spendgate_restore_drill +
#   var/storage/restore_drill and runs the same verification. --source-url additionally compares
#   the live source (read only) with the manifest. An INCOMPLETE backup is refused.
#   Passwords: never in a URL. PGPASSWORD, else POSTGRES_PASSWORD from .env (scripts/pg-env.sh).
#
# Restore targets are always dedicated drill names; spendgate_dev can never be a target.
# Bash 3.2 compatible (macOS /bin/bash): no associative arrays, mapfile or ${var,,}.
set -euo pipefail

PG_BASE="${PG_BASE_URL:-postgres://localhost:5432}"
API_PORT="${DRILL_API_PORT:-3300}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"
# shellcheck source=scripts/pg-env.sh
. scripts/pg-env.sh
reject_password_url "$PG_BASE"
load_pgpassword "$REPO_ROOT"

fail() {
  echo "restore-drill: FAIL: $*" >&2
  exit 1
}
step() { echo "restore-drill: $*" >&2; }

# Guards: this script drops databases and empties directories, but only drill targets.
guard_db() {
  case "$1" in
    spendgate_restore_drill | spendgate_*drill*_test) ;;
    *) fail "refusing to manage non-drill database: $1" ;;
  esac
}
guard_storage() {
  case "$1" in
    var/storage/restore_drill | var/storage/spendgate_*drill*_test) ;;
    *) fail "refusing to manage non-drill file store: $1" ;;
  esac
}

ADMIN_URL="$PG_BASE/postgres"
fresh_db() {
  guard_db "$1"
  dropdb --if-exists --force --maintenance-db="$ADMIN_URL" "$1"
  createdb --maintenance-db="$ADMIN_URL" "$1"
}
fresh_storage() {
  guard_storage "$1"
  if [ -d "$1" ]; then chmod -R u+w "$1"; fi
  rm -rf "$1"
  mkdir -p "$1"
}
q() { psql "$1" -X -v ON_ERROR_STOP=1 -At -c "$2"; }

# The built production server (NODE_ENV=production, worker OFF so restored data never sends mail
# or expires) must pass its own AC12.4 gate and answer /healthz 200 on the restored data.
# Production refuses the fake LLM adapter; this run never extracts, so its placeholder key is
# never sent anywhere.
healthz_on() {
  local url="$1" storage="$2" pid status=0 i
  npm run --silent build:server >&2 || fail "server bundle build failed"
  NODE_ENV=production DATABASE_URL="$url" FILE_STORAGE_DIR="$storage" PORT="$API_PORT" \
    APP_ORIGIN="http://localhost:$API_PORT" SMTP_HOST=smtp.invalid WORKER_ENABLED=false \
    ALERT_CHANNEL=disabled \
    UI_DIST_DIR="" LLM_ADAPTER="" ANTHROPIC_MODEL=claude-opus-5-5 \
    ANTHROPIC_API_KEY=restore-drill-never-extracts COMPANY_TAX_ID=1234567890 \
    node dist-server/server.mjs >&2 &
  pid=$!
  for i in $(seq 1 50); do
    status="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$API_PORT/healthz" || true)"
    [ "$status" = 200 ] && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.2
  done
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  [ "$status" = 200 ] || fail "/healthz on the restored data answered $status"
  echo "healthz: 200 (built server, NODE_ENV=production, WORKER_ENABLED=false, port $API_PORT)"
}

# Restores <backup dir> into a fresh drill database + store and verifies it against manifest.json.
# Appends its findings to $REPORT. Optional 4th argument: a live source URL to compare as well.
restore_and_verify() {
  local backup="$1" db="$2" storage="$3" source_url="${4:-}" url="$PG_BASE/$2" journal applied
  (cd "$backup" && shasum -a 256 -c SHA256SUMS >&2) || fail "backup checksums do not verify"
  if [ -f "$backup/INCOMPLETE" ]; then
    cat "$backup/INCOMPLETE" >&2
    fail "backup is INCOMPLETE: recorded files were missing or corrupt when it was taken"
  fi
  for f in db.dump manifest.json files.tar.gz; do
    [ -f "$backup/$f" ] || fail "backup has no $f"
  done
  fresh_db "$db"
  [ "$(q "$url" "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'drizzle')")" = 0 ] ||
    fail "$db is not empty before restore"
  pg_restore --no-owner --no-acl --exit-on-error --dbname="$url" "$backup/db.dump"
  fresh_storage "$storage"
  tar -xzf "$backup/files.tar.gz" -C "$storage"

  {
    echo
    echo "## Restore of $(basename "$backup") into $db + $storage"
    echo "### manifest verification"
  } >>"$REPORT"
  local extra=()
  if [ -n "$source_url" ]; then extra=(--source-url "$source_url"); fi
  npx tsx src/db/backup-manifest.ts verify "$backup/manifest.json" "$url" "$storage" \
    ${extra[@]+"${extra[@]}"} >>"$REPORT" || fail "restore does not match the backup manifest"

  journal="$(grep -c '"tag"' drizzle/meta/_journal.json)"
  applied="$(q "$url" "SELECT count(*) FROM drizzle.__drizzle_migrations")"
  DATABASE_URL="$url" npm run --silent db:check >>"$REPORT" 2>&1 ||
    fail "AC12.4 gate refuses the restored database (see $REPORT)"
  echo "migrations: journal=$journal applied=$applied gate=OK" >>"$REPORT"
  healthz_on "$url" "$storage" >>"$REPORT"
}

report_header() {
  {
    echo "# SpendGate restore drill report"
    echo "utc: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    echo "commit: $(git rev-parse HEAD)"
    echo "mode: $1"
    echo "pg_restore: $(pg_restore --version)"
  } >"$REPORT"
}

seal_report() {
  # The report is final only now, so its digest is appended last.
  local name
  name="$(basename "$REPORT")"
  (
    cd "$(dirname "$REPORT")"
    shasum -a 256 "$name" >>SHA256SUMS
    shasum -a 256 -c SHA256SUMS >&2
  )
  cat "$REPORT"
}

# ------------------------------------------------------------------------------- backup mode --
if [ "${1:-}" = "--from" ]; then
  BACKUP="${2:?usage: restore-drill.sh --from <backup dir> [--source-url <db url>]}"
  SOURCE_URL=""
  if [ "${3:-}" = "--source-url" ]; then SOURCE_URL="${4:?--source-url needs a value}"; fi
  if [ -n "$SOURCE_URL" ]; then reject_password_url "$SOURCE_URL"; fi
  BACKUP="$(cd "$BACKUP" && pwd)"
  REPORT="$BACKUP/restore-report.txt"
  report_header "backup ($BACKUP)"
  step "1/2 restoring $BACKUP into spendgate_restore_drill + var/storage/restore_drill"
  restore_and_verify "$BACKUP" spendgate_restore_drill var/storage/restore_drill "$SOURCE_URL"
  step "2/2 sealing the report"
  seal_report
  step "PASS -> $REPORT"
  exit 0
fi

# ------------------------------------------------------------------------------ fixture mode --
SRC="spendgate_drill_src_test"
DST="spendgate_restore_drill_test"
SRC_URL="$PG_BASE/$SRC"
DST_URL="$PG_BASE/$DST"
SRC_STORAGE="var/storage/$SRC"
DST_STORAGE="var/storage/$DST"
OUT_ROOT="${1:-backups}"
guard_db "$SRC"
guard_db "$DST"
# The report's commit must be exactly the code under test, and the drill must leave 0 diff
# (backups/, var/ and dist-server/ are gitignored).
[ -z "$(git status --porcelain)" ] || fail "working tree must be clean (0 diff) before the drill"

# Row counts, status mix and money sums; compared byte-for-byte between source and restore.
FINGERPRINT_SQL="
SELECT 'documents', count(*)::text FROM documents
UNION ALL SELECT 'ledger_entries', count(*)::text FROM ledger_entries
UNION ALL SELECT 'reservations', count(*)::text FROM reservations
UNION ALL SELECT 'sum_ledger_amount_minor', coalesce(sum(amount_minor), 0)::text FROM ledger_entries
UNION ALL SELECT 'sum_reservation_amount_minor', coalesce(sum(amount_minor), 0)::text FROM reservations
UNION ALL SELECT 'sum_envelope_limit_minor', coalesce(sum(limit_minor), 0)::text FROM budget_envelopes
UNION ALL SELECT 'sum_document_gross_minor', coalesce(sum(gross_minor), 0)::text FROM documents
UNION ALL SELECT 'status_' || status || coalesce('_' || quarantine_reason, '') || '_' || coalesce(currency, '-'),
  count(*)::text FROM documents GROUP BY status, quarantine_reason, currency
ORDER BY 1;"

# PostgreSQL 18 writes random \restrict / \unrestrict tokens and version headers on every run.
schema_of() {
  pg_dump --schema-only --no-owner --no-privileges "$1" |
    grep -Ev '^\\(un)?restrict |^-- (Dumped|Started|Completed)'
}

# Runs SQL that MUST be rejected by the database; the transaction is always rolled back.
expect_rejected() {
  local label="$1" stmt="$2" out
  if out="$(psql "$DST_URL" -X -v ON_ERROR_STOP=1 -At -c "BEGIN; $stmt; ROLLBACK;" 2>&1)"; then
    fail "$label was NOT rejected"
  fi
  printf '%s\n' "$out" | grep -q "$3" || fail "$label failed for the wrong reason: $out"
  echo "rejected: $label"
}

step "1/6 building source database $SRC and store $SRC_STORAGE"
fresh_db "$SRC"
fresh_storage "$SRC_STORAGE"
SPENDGATE_DRILL_FIXTURE=1 SPENDGATE_DRILL_STORAGE="$SRC_STORAGE" TEST_DATABASE_URL="$SRC_URL" \
  npx vitest run tests/restore-drill-fixture.test.ts >&2 || fail "source fixture failed"
for state in POSTED REVERSED QUARANTINED EXPIRED RESERVED DISCARDED; do
  [ "$(q "$SRC_URL" "SELECT count(*) FROM documents WHERE status = '$state'")" -gt 0 ] ||
    fail "source has no $state document"
done
for table in reservations ledger_entries audit_events admin_events; do
  [ "$(q "$SRC_URL" "SELECT count(*) FROM $table")" -gt 0 ] || fail "source $table is empty"
done
[ "$(q "$SRC_URL" "SELECT count(*) FROM documents WHERE file_storage_key IS NOT NULL")" -gt 0 ] ||
  fail "source has no stored PDF"
# AC20.7: a marked row whose file is gone; the backup must still be complete (exit 0).
[ "$(q "$SRC_URL" "SELECT count(*) FROM documents WHERE file_purged_at IS NOT NULL")" -gt 0 ] ||
  fail "source has no purged file"

step "2/6 backing up $SRC + $SRC_STORAGE"
OUT_DIR="$(bash scripts/backup.sh "$SRC_URL" "$OUT_ROOT" "$SRC_STORAGE")"
REPORT="$OUT_DIR/drill-report.txt"
report_header "fixture ($SRC -> $DST)"

step "3/6 restoring into brand-new $DST + $DST_STORAGE and verifying the manifest"
restore_and_verify "$OUT_DIR" "$DST" "$DST_STORAGE"

step "4/6 Phase A: data and invariant integrity (before any truncate)"
echo "## Phase A: fingerprint (source == restore)" >>"$REPORT"
q "$SRC_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-src"
q "$DST_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-dst"
[ -s "$OUT_DIR/.fp-src" ] || fail "empty source fingerprint"
diff -u "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst" >&2 || fail "fingerprint differs after restore"
cat "$OUT_DIR/.fp-dst" >>"$REPORT"

schema_of "$SRC_URL" >"$OUT_DIR/.schema-src"
schema_of "$DST_URL" >"$OUT_DIR/.schema-dst"
diff -u "$OUT_DIR/.schema-src" "$OUT_DIR/.schema-dst" >&2 || fail "schema differs after restore"
echo "schema: identical ($(wc -l <"$OUT_DIR/.schema-dst" | tr -d ' ') lines, restrict tokens filtered)" >>"$REPORT"
rm -f "$OUT_DIR/.schema-src" "$OUT_DIR/.schema-dst"

USD_ID="$(q "$DST_URL" "SELECT id FROM documents WHERE status = 'QUARANTINED' AND quarantine_reason = 'UNSUPPORTED_CONTENT' AND currency = 'USD' LIMIT 1")"
[ -n "$USD_ID" ] || fail "restored database lost the quarantined USD document"
{
  echo
  echo "## Phase A: guards still enforced on the restored database"
  expect_rejected "UPDATE ledger_entries" \
    "UPDATE ledger_entries SET amount_minor = amount_minor + 1" "ledger_entries is append-only"
  expect_rejected "DELETE FROM ledger_entries" "DELETE FROM ledger_entries" "ledger_entries is append-only"
  expect_rejected "UPDATE audit_events" "UPDATE audit_events SET event = event" "audit_events is append-only"
  expect_rejected "DELETE FROM audit_events" "DELETE FROM audit_events" "audit_events is append-only"
  expect_rejected "UPDATE admin_events" "UPDATE admin_events SET event = event" "admin_events is append-only"
  expect_rejected "DELETE FROM admin_events" "DELETE FROM admin_events" "admin_events is append-only"
  for table in ledger_entries audit_events admin_events; do
    expect_rejected "TRUNCATE $table" "TRUNCATE $table" "$table is append-only: TRUNCATE"
  done
  expect_rejected "USD document promoted to EXTRACTED" \
    "UPDATE documents SET status = 'EXTRACTED', quarantine_reason = NULL WHERE id = '$USD_ID'" \
    "documents_passed_currency_try"
} >>"$REPORT"
q "$DST_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-after"
diff -u "$OUT_DIR/.fp-dst" "$OUT_DIR/.fp-after" >&2 || fail "guard probes changed data"
rm -f "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst" "$OUT_DIR/.fp-after"

step "5/6 Phase B: npm run check, then npm run test:e2e against $DST"
TEST_DATABASE_URL="$DST_URL" npm run check >&2 || fail "npm run check failed on the restored database"
TEST_DATABASE_URL="$DST_URL" npm run test:e2e >&2 || fail "npm run test:e2e failed on the restored database"
{
  echo
  echo "## Phase B: gates against the restored database"
  echo "npm run check: PASS"
  echo "npm run test:e2e: PASS"
} >>"$REPORT"

step "6/6 sealing the report"
seal_report
[ -z "$(git status --porcelain)" ] || fail "drill left a diff in the working tree"
step "PASS -> $OUT_DIR"

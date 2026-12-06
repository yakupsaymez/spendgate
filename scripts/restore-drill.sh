#!/usr/bin/env bash
# Day 18 restore drill. Builds a representative source database through the real app flows,
# backs it up with scripts/backup.sh, restores into a brand-new empty database and proves:
#   Phase A (before any test truncates it): identical row counts and money sums, identical
#     schema, zero pending migrations, and the append-only / currency guards still firing.
#   Phase B: `npm run check` then `npm run test:e2e` pass against the restored database.
# Usage: bash scripts/restore-drill.sh [OUT_ROOT]
# Bash 3.2 compatible (macOS /bin/bash): no associative arrays, mapfile or ${var,,}.
set -euo pipefail

PG_BASE="${PG_BASE_URL:-postgres://localhost:5432}"
SRC="spendgate_drill_src_test"
DST="spendgate_restore_drill_test"
SRC_URL="$PG_BASE/$SRC"
DST_URL="$PG_BASE/$DST"
OUT_ROOT="${1:-backups}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

fail() {
  echo "restore-drill: FAIL: $*" >&2
  exit 1
}
step() { echo "restore-drill: $*" >&2; }

# Guard: this script drops databases; only the two dedicated drill names are ever allowed.
for name in "$SRC" "$DST"; do
  case "$name" in
    spendgate_*drill*_test) ;;
    *) fail "refusing to manage non-drill database: $name" ;;
  esac
done
# The report's commit must be exactly the code under test, and the drill must leave 0 diff
# (backups/ is gitignored).
[ -z "$(git status --porcelain)" ] || fail "working tree must be clean (0 diff) before the drill"

ADMIN_URL="$PG_BASE/postgres"
fresh_db() {
  dropdb --if-exists --maintenance-db="$ADMIN_URL" "$1"
  createdb --maintenance-db="$ADMIN_URL" "$1"
}
q() { psql "$1" -X -v ON_ERROR_STOP=1 -At -c "$2"; }

# Row counts, status mix and money sums; compared byte-for-byte between source and restore.
FINGERPRINT_SQL="
SELECT 'documents', count(*)::text FROM documents
UNION ALL SELECT 'document_lines', count(*)::text FROM document_lines
UNION ALL SELECT 'budget_envelopes', count(*)::text FROM budget_envelopes
UNION ALL SELECT 'reservations', count(*)::text FROM reservations
UNION ALL SELECT 'ledger_entries', count(*)::text FROM ledger_entries
UNION ALL SELECT 'audit_events', count(*)::text FROM audit_events
UNION ALL SELECT 'approval_tokens', count(*)::text FROM approval_tokens
UNION ALL SELECT 'outbox_messages', count(*)::text FROM outbox_messages
UNION ALL SELECT 'users', count(*)::text FROM users
UNION ALL SELECT 'departments', count(*)::text FROM departments
UNION ALL SELECT 'drizzle_migrations', count(*)::text FROM drizzle.__drizzle_migrations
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

step "1/6 building source database $SRC"
fresh_db "$SRC"
SPENDGATE_DRILL_FIXTURE=1 TEST_DATABASE_URL="$SRC_URL" \
  npx vitest run tests/restore-drill-fixture.test.ts >&2 || fail "source fixture failed"
for state in POSTED REVERSED QUARANTINED EXPIRED RESERVED; do
  [ "$(q "$SRC_URL" "SELECT count(*) FROM documents WHERE status = '$state'")" -gt 0 ] ||
    fail "source has no $state document"
done
for table in reservations ledger_entries audit_events; do
  [ "$(q "$SRC_URL" "SELECT count(*) FROM $table")" -gt 0 ] || fail "source $table is empty"
done

step "2/6 backing up $SRC"
OUT_DIR="$(bash scripts/backup.sh "$SRC_URL" "$OUT_ROOT")"
[ -f "$OUT_DIR/db.dump" ] || fail "backup produced no db.dump"
REPORT="$OUT_DIR/drill-report.txt"

step "3/6 restoring into brand-new $DST"
fresh_db "$DST"
[ "$(q "$DST_URL" "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'drizzle')")" = 0 ] ||
  fail "$DST is not empty before restore"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$DST_URL" "$OUT_DIR/db.dump"

step "4/6 Phase A: data and invariant integrity (before any truncate)"
{
  echo "# SpendGate restore drill report"
  echo "utc: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  echo "commit: $(git rev-parse HEAD)"
  echo "source: $SRC -> restore: $DST"
  echo "pg_dump: $(pg_dump --version)"
  echo
  echo "## Phase A: fingerprint (source == restore)"
} >"$REPORT"

q "$SRC_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-src"
q "$DST_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-dst"
[ -s "$OUT_DIR/.fp-src" ] || fail "empty source fingerprint"
diff -u "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst" >&2 || fail "fingerprint differs after restore"
cat "$OUT_DIR/.fp-dst" >>"$REPORT"

schema_of "$SRC_URL" >"$OUT_DIR/.schema-src"
schema_of "$DST_URL" >"$OUT_DIR/.schema-dst"
diff -u "$OUT_DIR/.schema-src" "$OUT_DIR/.schema-dst" >&2 || fail "schema differs after restore"
echo "schema: identical ($(wc -l <"$OUT_DIR/.schema-dst" | tr -d ' ') lines, restrict tokens filtered)" >>"$REPORT"
rm -f "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst" "$OUT_DIR/.schema-src" "$OUT_DIR/.schema-dst"

JOURNAL="$(grep -c '"tag"' drizzle/meta/_journal.json)"
APPLIED="$(q "$DST_URL" "SELECT count(*) FROM drizzle.__drizzle_migrations")"
[ "$APPLIED" = "$JOURNAL" ] || fail "applied migrations $APPLIED != journal $JOURNAL"
DATABASE_URL="$DST_URL" npm run --silent db:migrate >&2 || fail "db:migrate failed on restore"
AFTER="$(q "$DST_URL" "SELECT count(*) FROM drizzle.__drizzle_migrations")"
[ "$AFTER" = "$JOURNAL" ] || fail "db:migrate changed history: $APPLIED -> $AFTER"
echo "migrations: journal=$JOURNAL applied=$APPLIED after_db_migrate=$AFTER pending=0" >>"$REPORT"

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
  expect_rejected "USD document promoted to EXTRACTED" \
    "UPDATE documents SET status = 'EXTRACTED', quarantine_reason = NULL WHERE id = '$USD_ID'" \
    "documents_passed_currency_try"
} >>"$REPORT"
q "$SRC_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-src"
q "$DST_URL" "$FINGERPRINT_SQL" >"$OUT_DIR/.fp-dst"
[ -s "$OUT_DIR/.fp-dst" ] || fail "empty fingerprint after guard probes"
diff -u "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst" >&2 || fail "guard probes changed data"
rm -f "$OUT_DIR/.fp-src" "$OUT_DIR/.fp-dst"

step "5/6 Phase B: npm run check, then npm run test:e2e against $DST"
TEST_DATABASE_URL="$DST_URL" npm run check >&2 || fail "npm run check failed on the restored database"
TEST_DATABASE_URL="$DST_URL" npm run test:e2e >&2 || fail "npm run test:e2e failed on the restored database"
{
  echo
  echo "## Phase B: gates against the restored database"
  echo "npm run check: PASS"
  echo "npm run test:e2e: PASS"
} >>"$REPORT"

step "6/6 sealing the manifest"
# drill-report.txt is final only now, so its digest is appended last.
(
  cd "$OUT_DIR"
  shasum -a 256 drill-report.txt >>SHA256SUMS
  shasum -a 256 -c SHA256SUMS >&2
)
[ -z "$(git status --porcelain)" ] || fail "drill left a diff in the working tree"

cat "$REPORT"
step "PASS -> $OUT_DIR"

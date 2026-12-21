#!/usr/bin/env bash
# Machine-loss restore (ADR-0015 §4, B4): fetch one off-site version, verify it, decrypt it.
#
#   RESTORE_S3_ENDPOINT=… RESTORE_S3_REGION=… RESTORE_S3_BUCKET=… \
#   RESTORE_S3_ACCESS_KEY_ID=… RESTORE_S3_SECRET_ACCESS_KEY=… \
#     bash scripts/restore-offsite.sh --identity <700 mktemp dir>/identity.txt \
#       [--version-id <id>] [--key <object name>]
#
# --key picks the object (default spendgate/backup.tar.age, production's; the live check's is
# livecheck/backup.tar.age, ADR-0015 §4). The download refuses an invalid name before any request.
# The read-only restore key (Apple Passwords) is set in this shell only, never in .env. The
# private key comes from Apple Passwords into a temporary mode-700 folder (mktemp -d) for this run
# only and is removed afterwards (RUNBOOK). Steps:
#   1. download the current version of --key (or --version-id); size and sha256 must match the metadata
#   2. if backups/ops/OFFSITE-SHA256SUMS exists (ops' own folder, K1), its one line for
#      <stamp>.tar.age must verify (the other lines' containers are not here, so only that line
#      is checked)
#   3. stock `age -d` into a temporary file, then unpack exactly the five files
#   4. the inner SHA256SUMS verifies; the manifest is verified by the drill this script names
# Output: var/restore-offsite/<stamp>/ (RESTORE_OFFSITE_DIR). It then prints the
# restore-drill.sh --from command; run that next (it reads PGPASSWORD or .env, RUNBOOK).
# Bash 3.2 compatible (macOS /bin/bash).
set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"
OUT="${RESTORE_OFFSITE_DIR:-var/restore-offsite}"
BACKUPS="${RESTORE_OFFSITE_BACKUPS:-backups/ops}"
FILES="SHA256SUMS build-info.json db.dump files.tar.gz manifest.json"

fail() {
  echo "restore-offsite: FAIL: $*" >&2
  exit 1
}
say() { echo "restore-offsite: $*" >&2; }

IDENTITY=""
VERSION_ID=""
# Review 3: the object name; production's by default, never inherited from the shell.
KEY="spendgate/backup.tar.age"
while [ $# -gt 0 ]; do
  case "$1" in
    --identity) IDENTITY="${2:?--identity needs a file}" && shift 2 ;;
    --version-id) VERSION_ID="${2:?--version-id needs a value}" && shift 2 ;;
    --key) KEY="${2:?--key needs an object name}" && shift 2 ;;
    *) fail "unknown argument: $1" ;;
  esac
done
export RESTORE_S3_OBJECT_KEY="$KEY"
[ -n "$IDENTITY" ] ||
  fail "usage: restore-offsite.sh --identity <file> [--version-id <id>] [--key <object name>]"
[ -f "$IDENTITY" ] || fail "identity file not found"
command -v age >/dev/null || fail "stock age is not installed (brew install age)"

say "1/4 download and metadata check"
mkdir -p "$OUT"
STAMP="$(npm run --silent offsite:fetch -- "$OUT" ${VERSION_ID:+"$VERSION_ID"})" ||
  fail "download did not verify"
case "$STAMP" in
  [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z) ;;
  *) fail "no valid stamp from the download" ;;
esac
CONTAINER="$OUT/$STAMP.tar.age"
DEST="$OUT/$STAMP"
[ ! -e "$DEST" ] || fail "$DEST exists already; move it away first"

say "2/4 local summary"
if [ -f "$BACKUPS/OFFSITE-SHA256SUMS" ]; then
  LINE="$(grep -E "^[0-9a-f]{64}  $STAMP\.tar\.age\$" "$BACKUPS/OFFSITE-SHA256SUMS" || true)"
  [ -n "$LINE" ] || fail "OFFSITE-SHA256SUMS has no line for $STAMP.tar.age"
  [ "$(printf '%s\n' "$LINE" | wc -l | tr -d ' ')" = 1 ] ||
    fail "OFFSITE-SHA256SUMS has more than one line for $STAMP.tar.age"
  (cd "$OUT" && printf '%s\n' "$LINE" | shasum -a 256 -c -) >&2 ||
    fail "$STAMP.tar.age does not match OFFSITE-SHA256SUMS"
else
  say "no local OFFSITE-SHA256SUMS (machine gone): the metadata check of step 1 stands alone"
fi

say "3/4 decrypt with stock age, unpack the five files"
WORK="$(mktemp -d "$OUT/.$STAMP.partial-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
age -d -i "$IDENTITY" -o "$WORK/backup.tar" "$CONTAINER" || fail "age could not decrypt"
# C9: FILES is in C order; a UTF-8 sort ignores case first and puts SHA256SUMS last.
LISTED="$(tar -tf "$WORK/backup.tar" | LC_ALL=C sort | tr '\n' ' ')"
[ "$LISTED" = "$FILES " ] || fail "the container does not hold exactly the five backup files"
# AC23C.5: five plain files (`-`); a link (`l`, `h`) with a right name would point outside of it.
TYPES="$(LC_ALL=C tar -tvf "$WORK/backup.tar" | LC_ALL=C cut -c1 | tr -d '\n')" ||
  fail "tar could not list the container"
[ "$TYPES" = "-----" ] || fail "the container holds an entry that is not a plain file"
mkdir "$WORK/out"
tar -xf "$WORK/backup.tar" -C "$WORK/out"

say "4/4 inner SHA256SUMS"
(cd "$WORK/out" && shasum -a 256 -c SHA256SUMS) >&2 || fail "inner SHA256SUMS does not verify"
mv "$WORK/out" "$DEST"
say "PASS -> $DEST"
say "next: bash scripts/restore-drill.sh --from $DEST"

#!/usr/bin/env bash
# Sourced by scripts/backup.sh and scripts/restore-drill.sh (ADR-0007): database passwords never
# travel on a command line. libpq tools and postgres.js both read PGPASSWORD from the environment;
# when it is unset, POSTGRES_PASSWORD from the repository's .env (the compose database) is used.

# Refuses `scheme://user:password@host` arguments: they would show up in `ps` and shell history.
reject_password_url() {
  case "$1" in
    *://*:*@*)
      echo "${0##*/}: refusing a database URL with a password; use PGPASSWORD or POSTGRES_PASSWORD in .env" >&2
      exit 2
      ;;
  esac
}

# Exports PGPASSWORD from .env without sourcing it (.env values are not shell-quoted).
load_pgpassword() {
  local env_file="$1/.env" value
  [ -n "${PGPASSWORD:-}" ] && return 0
  [ -f "$env_file" ] || return 0
  value="$(sed -n 's/^POSTGRES_PASSWORD=//p' "$env_file" | tail -n 1)"
  value="${value%\"}"
  value="${value#\"}"
  value="${value%\'}"
  value="${value#\'}"
  # Read it the way docker compose does: `$$` in .env is one literal `$`.
  value="${value//\$\$/\$}"
  if [ -n "$value" ]; then export PGPASSWORD="$value"; fi
  return 0
}

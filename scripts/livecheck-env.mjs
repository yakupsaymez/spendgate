// `npm run smoke -- --livecheck up --ops` (ADR-0015, B11, plan answer 9): the only place a live
// check reads .env, and only these names. Anthropic, PostgreSQL and the admin stay placeholders.
// A missing or empty name stops the run before anything starts; only names are ever printed.
// Review 3 (D3): production's HEARTBEAT_URL and BACKUP_S3_OBJECT_KEY are never read. The live
// check beats its own Healthchecks check (LIVECHECK_HEARTBEAT_URL, handed on as HEARTBEAT_URL)
// and writes its own object, a fixed name set here, never from .env.
import { readFileSync } from "node:fs";

const LIVECHECK_OBJECT_KEY = "livecheck/backup.tar.age";

const ALLOWLIST = [
  "ALERT_SMTP_HOST",
  "ALERT_SMTP_PORT",
  "ALERT_SMTP_USER",
  "ALERT_SMTP_PASS",
  "ALERT_SMTP_FROM",
  "ALERT_EMAIL_TO",
  "LIVECHECK_HEARTBEAT_URL",
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_REGION",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "BACKUP_AGE_RECIPIENT",
];

/** `KEY=value` lines; blank lines and `#` comments skipped, one pair of outer quotes dropped. */
export function parseDotenv(text) {
  const values = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at <= 0) continue;
    let value = line.slice(at + 1).trim();
    if (value.length >= 2 && /^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    values.set(line.slice(0, at).trim(), value);
  }
  return values;
}

/** The stack's environment from the allowlist in `path`, or an error naming every missing one. */
export function livecheckOpsEnv(path) {
  const values = parseDotenv(readFileSync(path, "utf8"));
  const missing = ALLOWLIST.filter((name) => !values.get(name));
  if (missing.length > 0) {
    throw new Error(`--ops needs these in .env (missing or empty): ${missing.join(", ")}`);
  }
  const env = Object.fromEntries(ALLOWLIST.map((name) => [name, values.get(name)]));
  env.HEARTBEAT_URL = env.LIVECHECK_HEARTBEAT_URL;
  delete env.LIVECHECK_HEARTBEAT_URL;
  env.BACKUP_S3_OBJECT_KEY = LIVECHECK_OBJECT_KEY;
  return env;
}

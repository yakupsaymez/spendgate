import { z } from "zod";
import { isObjectKey, OBJECT_KEY } from "./offsite";

/** ADR-0015 §3: the `ops` service's environment. Secrets are never logged: only variable names. */
const S3_NAMES = [
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_REGION",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "BACKUP_AGE_RECIPIENT",
] as const;

const HHMM = /^\d{2}:\d{2}$/;
const blankIsUnset = (v: unknown) => (v === "" ? undefined : v);
const req = z.preprocess(blankIsUnset, z.string());
const int = (min: number, max: number, fallback: number) =>
  z.preprocess(blankIsUnset, z.coerce.number().int().min(min).max(max).default(fallback));
const schema = z.object({
  DATABASE_URL: req,
  FILE_STORAGE_DIR: req,
  BACKUP_OUT_DIR: req,
  BACKUP_DAILY_AT: z.preprocess(blankIsUnset, z.string().regex(HHMM).default("03:00")),
  BACKUP_LOCAL_KEEP: int(0, 365, 7),
  BACKUP_LOCK_WAIT_SEC: int(0, 86_400, 600),
  BACKUP_OFFSITE: z.preprocess(blankIsUnset, z.enum(["enabled", "disabled"]).default("enabled")),
  // Review 3: production's name by default; the live check passes its own.
  BACKUP_S3_OBJECT_KEY: z.preprocess(
    blankIsUnset,
    z.string().refine(isObjectKey).default(OBJECT_KEY),
  ),
  CERT_CHECK_URL: z.preprocess(blankIsUnset, z.string().optional()),
  CERT_CHECK_CA: z.preprocess(blankIsUnset, z.string().default("var/tls/root.crt")),
  CERT_CHECK_ADDRESS: z.preprocess(blankIsUnset, z.string().optional()),
  // AC22.7 (C8b): a secret; an invalid value is a configuration error reported by name only.
  HEARTBEAT_URL: z.preprocess(blankIsUnset, z.url({ protocol: /^https?$/ }).optional()),
  MONITOR_STATE_DIR: z.preprocess(blankIsUnset, z.string().default("var/monitor")),
});
export type Env = Record<string, string | undefined>;
export type Config = z.infer<typeof schema> & { s3: Record<(typeof S3_NAMES)[number], string> };

/** Names only, never values: the missing or invalid variables, or the config. */
export function parseConfig(env: Env): { ok: true; cfg: Config } | { ok: false; names: string[] } {
  const parsed = schema.safeParse(env);
  const names = parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0]));
  const offsite = (blankIsUnset(env.BACKUP_OFFSITE) ?? "enabled") === "enabled";
  if (offsite) names.push(...S3_NAMES.filter((n) => !blankIsUnset(env[n])));
  if (offsite && env.BACKUP_AGE_RECIPIENT && !env.BACKUP_AGE_RECIPIENT.startsWith("age1")) {
    names.push("BACKUP_AGE_RECIPIENT");
  }
  if (!parsed.success || names.length > 0) return { ok: false, names: [...new Set(names)] };
  const s3 = Object.fromEntries(S3_NAMES.map((n) => [n, env[n] ?? ""])) as Config["s3"];
  return { ok: true, cfg: { ...parsed.data, s3 } };
}

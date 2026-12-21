import { z } from "zod";

/**
 * The operations half of the API environment (ADR-0015 §5, §6): the alert sender and the monitor.
 * Split out of env.ts (Slice 23 pre-split) together with the field helpers both halves share.
 */

export const PRODUCTION_SMTP_PORT = 587;

export const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);
export const optional = z.preprocess(blankToUndefined, z.string().optional());
export const port = z.preprocess(
  blankToUndefined,
  z.coerce.number().int().min(1).max(65_535).optional(),
);
export const flag = z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false"));
const intIn = (min: number, max: number, fallback: number) =>
  z.preprocess(blankToUndefined, z.coerce.number().int().min(min).max(max).default(fallback));

export type SmtpConfig = {
  host: string;
  port: number;
  user: string | undefined;
  pass: string | undefined;
  from: string;
  /** PRODUCT S16: plain text to a non-loopback host, only for a credential-less catcher. */
  allowPlaintext: boolean;
};

/** ADR-0015 §5 (E3): the operations alert sender, separate from the approval mail (SMTP_*). */
export type AlertConfig = { smtp: SmtpConfig; to: string } | "disabled";

/** ADR-0015 §5, B10: the monitor's thresholds and state. `heartbeatUrl` is a secret (§6). */
export type MonitorConfig = {
  heartbeatUrl: string | undefined;
  intervalMs: number;
  probeEveryMs: number;
  maxBackupAgeMs: number;
  workerFailedToursLimit: number;
  /** `ops_state`, read only (run.json, cert.json). */
  opsStateDir: string;
  /** `monitor_state`: the start record and the notified conditions. */
  stateDir: string;
  /** #124: a live check's alerts say so in the subject; never set in production. */
  subjectTag: "livecheck" | undefined;
};

export const OPS_FIELDS = {
  ALERT_CHANNEL: z.preprocess(blankToUndefined, z.enum(["disabled"]).optional()),
  ALERT_SMTP_HOST: optional,
  ALERT_SMTP_PORT: port,
  ALERT_SMTP_USER: optional,
  ALERT_SMTP_PASS: optional,
  ALERT_SMTP_FROM: optional,
  ALERT_SMTP_ALLOW_PLAINTEXT: flag,
  ALERT_EMAIL_TO: optional,
  // #124: fixed by docker-compose.livecheck.yml; the default compose never passes it.
  ALERT_SUBJECT_TAG: z.preprocess(blankToUndefined, z.enum(["livecheck"]).optional()),
  // ADR-0015 §5, §6: the message names the variable only; the URL is a secret.
  HEARTBEAT_URL: z.preprocess(
    blankToUndefined,
    z.url({ protocol: /^https?$/, error: "must be an http(s) URL" }).optional(),
  ),
  MONITOR_INTERVAL_MS: intIn(1_000, 3_600_000, 300_000),
  ALERT_SMTP_PROBE_MS: intIn(60_000, 86_400_000, 3_600_000),
  BACKUP_MAX_AGE_HOURS: intIn(1, 720, 26),
  MONITOR_WORKER_FAILED_TOURS: intIn(1, 100, 3),
  OPS_STATE_DIR: z.preprocess(blankToUndefined, z.string().default("var/ops")),
  MONITOR_STATE_DIR: z.preprocess(blankToUndefined, z.string().default("var/monitor")),
};

type OpsParsed = z.infer<z.ZodObject<typeof OPS_FIELDS>>;

export function monitorConfig(e: OpsParsed): MonitorConfig {
  return {
    heartbeatUrl: e.HEARTBEAT_URL,
    intervalMs: e.MONITOR_INTERVAL_MS,
    probeEveryMs: e.ALERT_SMTP_PROBE_MS,
    maxBackupAgeMs: e.BACKUP_MAX_AGE_HOURS * 3_600_000,
    workerFailedToursLimit: e.MONITOR_WORKER_FAILED_TOURS,
    opsStateDir: e.OPS_STATE_DIR,
    stateDir: e.MONITOR_STATE_DIR,
    subjectTag: e.ALERT_SUBJECT_TAG,
  };
}

const ALERT_REQUIRED = ["ALERT_SMTP_HOST", "ALERT_SMTP_FROM", "ALERT_EMAIL_TO"] as const;
export const ALERT_HINT = " (or ALERT_CHANNEL=disabled)";

/**
 * ADR-0015 §5 (E3, B11): production needs a configured channel or the explicit opt-out; in
 * development no ALERT_* at all means disabled, but a partial setup is refused by name.
 * Returns the missing names instead of a config when it cannot build one.
 */
export function alertConfig(e: OpsParsed, production: boolean): AlertConfig | string[] {
  if (e.ALERT_CHANNEL === "disabled") return "disabled";
  const { ALERT_SMTP_HOST: host, ALERT_SMTP_FROM: from, ALERT_EMAIL_TO: to } = e;
  if (host && from && to) {
    return {
      to,
      smtp: {
        host,
        port: e.ALERT_SMTP_PORT ?? PRODUCTION_SMTP_PORT,
        user: e.ALERT_SMTP_USER,
        pass: e.ALERT_SMTP_PASS,
        from,
        allowPlaintext: e.ALERT_SMTP_ALLOW_PLAINTEXT === "true",
      },
    };
  }
  const anySet = [host, from, to, e.ALERT_SMTP_USER, e.ALERT_SMTP_PASS, e.ALERT_SMTP_PORT].some(
    (v) => v !== undefined,
  );
  if (!production && !anySet) return "disabled";
  return ALERT_REQUIRED.filter((name) => !e[name]);
}

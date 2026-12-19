import { z } from "zod";

/**
 * R1 / ADR-0005: the one place the API reads its delivery and security settings. In production
 * SMTP_HOST, APP_ORIGIN, DATABASE_URL and FILE_STORAGE_DIR are required (AC12.1, ADR-0007), so a
 * misconfigured server never starts on a localhost default; development falls back to the local
 * dev host and Mailpit; tests capture email and never use SMTP.
 *
 * LLM (ADR-0002 §8, ADR-0007): production always uses the real Anthropic adapter, so
 * ANTHROPIC_API_KEY and ANTHROPIC_MODEL are required and LLM_ADAPTER=fake is refused. The fake
 * adapter runs only under NODE_ENV=test, or in development when chosen with LLM_ADAPTER=fake.
 */
export type LlmConfig =
  | { adapter: "fake" }
  | { adapter: "anthropic"; apiKey: string; model: string; timeoutMs: number };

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
type AlertConfig = { smtp: SmtpConfig; to: string } | "disabled";

export type AppEnv = {
  nodeEnv: "production" | "development" | "test";
  /** The only origin trusted for state-changing requests; also the base of emailed links. */
  appOrigin: string;
  /** Read the client IP from X-Forwarded-For (only behind a trusted reverse proxy). */
  trustProxy: boolean;
  /** NULL under NODE_ENV=test: tests and CI capture emails and never reach the network. */
  smtp: SmtpConfig | null;
  /** NULL under NODE_ENV=test; production needs ALERT_* or ALERT_CHANNEL=disabled (E3). */
  alerts: AlertConfig | null;
  /** The in-process SLA/outbox worker (ADR-0005); `WORKER_ENABLED=false` for restore drills. */
  workerEnabled: boolean;
  /** Milliseconds between worker rounds; 60 s unless a test needs a faster round (AC20.2). */
  workerIntervalMs: number;
  /** Production only: the built UI the API serves (ADR-0007); null = API only. */
  uiDistDir: string | null;
  llm: LlmConfig;
  /** AC15.10: required in production; unset elsewhere → XML quarantines RECIPIENT_UNCONFIGURED. */
  companyTaxId: string | undefined;
  monitor: MonitorConfig;
};

/** ADR-0015 §5, B10: the monitor's thresholds and state. `heartbeatUrl` is a secret (§6). */
type MonitorConfig = {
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

const TEST_ORIGIN = "http://localhost:5174";
/** Local development: the Vite dev host and a Mailpit SMTP catcher (CLAUDE.md, .env.example). */
const DEV_DEFAULTS = {
  APP_ORIGIN: "http://spendgate.localhost:5175",
  SMTP_HOST: "localhost",
  SMTP_PORT: 1025,
};
const PRODUCTION_SMTP_PORT = 587;
const PRODUCTION_UI_DIST_DIR = "dist";

const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optional = z.preprocess(blankToUndefined, z.string().optional());

const port = z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(65_535).optional());
const flag = z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false"));

const intIn = (min: number, max: number, fallback: number) =>
  z.preprocess(blankToUndefined, z.coerce.number().int().min(min).max(max).default(fallback));

const origin = z.url().refine((u) => new URL(u).origin === u, {
  message: "must be a bare origin such as https://spendgate.example (no path or trailing slash)",
});

const schema = z.object({
  NODE_ENV: z.preprocess(
    blankToUndefined,
    z.enum(["production", "development", "test"]).default("development"),
  ),
  APP_ORIGIN: z.preprocess(blankToUndefined, origin.optional()),
  TRUST_PROXY: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false")),
  SMTP_HOST: optional,
  SMTP_PORT: port,
  SMTP_USER: optional,
  SMTP_PASS: optional,
  SMTP_FROM: z.preprocess(
    blankToUndefined,
    z.string().default("SpendGate <no-reply@spendgate.local>"),
  ),
  SMTP_ALLOW_PLAINTEXT: flag,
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
  DATABASE_URL: optional,
  FILE_STORAGE_DIR: optional,
  WORKER_ENABLED: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("true")),
  WORKER_INTERVAL_MS: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(100).max(3_600_000).default(60_000),
  ),
  LLM_ADAPTER: z.preprocess(blankToUndefined, z.enum(["fake", "anthropic"]).optional()),
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: optional,
  // ADR-0010 §6 (AC15.10): the company's own VKN/TCKN, the only accepted e-Fatura recipient.
  COMPANY_TAX_ID: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d{10,11}$/, "must be a VKN (10 digits) or TCKN (11 digits)")
      .optional(),
  ),
  ANTHROPIC_TIMEOUT_MS: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^[1-9]\d{0,14}$/, "must be a positive integer (milliseconds)")
      .default("60000"),
  ),
});

type Parsed = z.infer<typeof schema>;

function llmConfig(e: Parsed): LlmConfig {
  const { LLM_ADAPTER: choice, ANTHROPIC_API_KEY: apiKey, ANTHROPIC_MODEL: model } = e;
  if (choice === "fake") {
    if (e.NODE_ENV === "production") {
      throw new Error(
        "invalid environment: LLM_ADAPTER=fake is not allowed in production (ADR-0002 §8)",
      );
    }
    return { adapter: "fake" };
  }
  if (apiKey && model) {
    return { adapter: "anthropic", apiKey, model, timeoutMs: Number(e.ANTHROPIC_TIMEOUT_MS) };
  }
  // Tests never reach the network: no key and no model means the fake adapter.
  if (e.NODE_ENV === "test" && !choice && !apiKey && !model) return { adapter: "fake" };
  const missing = [!apiKey && "ANTHROPIC_API_KEY", !model && "ANTHROPIC_MODEL"].filter(Boolean);
  const hint =
    e.NODE_ENV === "development" && !choice ? " (or LLM_ADAPTER=fake for local development)" : "";
  throw new Error(`invalid environment: ${missing.join(", ")} required${hint}`);
}

/** PRODUCT S16: plain text is allowed only where no credential could travel over it. */
function refusePlaintextWithCredentials(e: Parsed): void {
  const bad = [
    e.SMTP_ALLOW_PLAINTEXT === "true" && (e.SMTP_USER || e.SMTP_PASS) && "SMTP_ALLOW_PLAINTEXT",
    e.ALERT_SMTP_ALLOW_PLAINTEXT === "true" &&
      (e.ALERT_SMTP_USER || e.ALERT_SMTP_PASS) &&
      "ALERT_SMTP_ALLOW_PLAINTEXT",
  ].filter(Boolean);
  if (bad.length > 0) {
    throw new Error(
      `invalid environment: ${bad.join(", ")}=true is not allowed with SMTP credentials (PRODUCT S16)`,
    );
  }
}

const ALERT_REQUIRED = ["ALERT_SMTP_HOST", "ALERT_SMTP_FROM", "ALERT_EMAIL_TO"] as const;
const ALERT_HINT = " (or ALERT_CHANNEL=disabled)";

/**
 * ADR-0015 §5 (E3, B11): production needs a configured channel or the explicit opt-out; in
 * development no ALERT_* at all means disabled, but a partial setup is refused by name.
 * Returns the missing names instead of a config when it cannot build one.
 */
function alertConfig(e: Parsed, production: boolean): AlertConfig | string[] {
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

export function loadEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`invalid environment: ${fields}`);
  }
  const e = parsed.data;
  refusePlaintextWithCredentials(e);
  const production = e.NODE_ENV === "production";
  const base = {
    nodeEnv: e.NODE_ENV,
    trustProxy: e.TRUST_PROXY === "true",
    workerEnabled: e.WORKER_ENABLED === "true",
    workerIntervalMs: e.WORKER_INTERVAL_MS,
    // An explicit empty UI_DIST_DIR means API only; unset means the image's dist/.
    uiDistDir: production ? (raw.UI_DIST_DIR ?? PRODUCTION_UI_DIST_DIR) || null : null,
    companyTaxId: e.COMPANY_TAX_ID,
    monitor: {
      heartbeatUrl: e.HEARTBEAT_URL,
      intervalMs: e.MONITOR_INTERVAL_MS,
      probeEveryMs: e.ALERT_SMTP_PROBE_MS,
      maxBackupAgeMs: e.BACKUP_MAX_AGE_HOURS * 3_600_000,
      workerFailedToursLimit: e.MONITOR_WORKER_FAILED_TOURS,
      opsStateDir: e.OPS_STATE_DIR,
      stateDir: e.MONITOR_STATE_DIR,
      subjectTag: e.ALERT_SUBJECT_TAG,
    },
  };
  if (e.NODE_ENV === "test") {
    const appOrigin = e.APP_ORIGIN ?? TEST_ORIGIN;
    return { ...base, appOrigin, smtp: null, alerts: null, llm: llmConfig(e) };
  }

  const appOrigin = e.APP_ORIGIN ?? (production ? undefined : DEV_DEFAULTS.APP_ORIGIN);
  const host = e.SMTP_HOST ?? (production ? undefined : DEV_DEFAULTS.SMTP_HOST);
  const missing = [
    !host && "SMTP_HOST",
    !appOrigin && "APP_ORIGIN",
    production && !e.DATABASE_URL && "DATABASE_URL",
    production && !e.FILE_STORAGE_DIR && "FILE_STORAGE_DIR",
    production && !e.ANTHROPIC_API_KEY && "ANTHROPIC_API_KEY",
    production && !e.ANTHROPIC_MODEL && "ANTHROPIC_MODEL",
    production && !e.COMPANY_TAX_ID && "COMPANY_TAX_ID",
  ].filter(Boolean);
  const alerts = alertConfig(e, production);
  const alertMissing = Array.isArray(alerts) ? alerts : [];
  if (!host || !appOrigin || missing.length > 0) {
    const hint = alertMissing.length > 0 ? ALERT_HINT : "";
    const names = [...missing, ...alertMissing].join(", ");
    throw new Error(`invalid environment: ${names} required in production${hint}`);
  }
  if (Array.isArray(alerts)) {
    const where = production ? " in production" : "";
    throw new Error(`invalid environment: ${alerts.join(", ")} required${where}${ALERT_HINT}`);
  }
  const llm = llmConfig(e);
  return {
    ...base,
    llm,
    appOrigin,
    alerts,
    smtp: {
      host,
      port: e.SMTP_PORT ?? (production ? PRODUCTION_SMTP_PORT : DEV_DEFAULTS.SMTP_PORT),
      user: e.SMTP_USER,
      pass: e.SMTP_PASS,
      from: e.SMTP_FROM,
      allowPlaintext: e.SMTP_ALLOW_PLAINTEXT === "true",
    },
  };
}

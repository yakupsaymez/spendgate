import { z } from "zod";

/**
 * R1 / ADR-0005: the one place the API reads its delivery and security settings. In production
 * SMTP_HOST, APP_ORIGIN, DATABASE_URL and FILE_STORAGE_DIR are required (AC12.1, ADR-0007), so a
 * misconfigured server never starts on a localhost default; development falls back to the local
 * dev host and Mailpit; tests capture email and never use SMTP.
 */
export type SmtpConfig = {
  host: string;
  port: number;
  user: string | undefined;
  pass: string | undefined;
  from: string;
};

export type AppEnv = {
  nodeEnv: "production" | "development" | "test";
  /** The only origin trusted for state-changing requests; also the base of emailed links. */
  appOrigin: string;
  /** Read the client IP from X-Forwarded-For (only behind a trusted reverse proxy). */
  trustProxy: boolean;
  /** NULL under NODE_ENV=test: tests and CI capture emails and never reach the network. */
  smtp: SmtpConfig | null;
  /** The in-process SLA/outbox worker (ADR-0005); `WORKER_ENABLED=false` for restore drills. */
  workerEnabled: boolean;
  /** Production only: the built UI the API serves (ADR-0007); null = API only. */
  uiDistDir: string | null;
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
  SMTP_PORT: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(65_535).optional()),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  SMTP_FROM: z.preprocess(
    blankToUndefined,
    z.string().default("SpendGate <no-reply@spendgate.local>"),
  ),
  DATABASE_URL: optional,
  FILE_STORAGE_DIR: optional,
  WORKER_ENABLED: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("true")),
});

export function loadEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`invalid environment: ${fields}`);
  }
  const e = parsed.data;
  const production = e.NODE_ENV === "production";
  const base = {
    nodeEnv: e.NODE_ENV,
    trustProxy: e.TRUST_PROXY === "true",
    workerEnabled: e.WORKER_ENABLED === "true",
    // An explicit empty UI_DIST_DIR means API only; unset means the image's dist/.
    uiDistDir: production ? (raw.UI_DIST_DIR ?? PRODUCTION_UI_DIST_DIR) || null : null,
  };
  if (e.NODE_ENV === "test") return { ...base, appOrigin: e.APP_ORIGIN ?? TEST_ORIGIN, smtp: null };

  const appOrigin = e.APP_ORIGIN ?? (production ? undefined : DEV_DEFAULTS.APP_ORIGIN);
  const host = e.SMTP_HOST ?? (production ? undefined : DEV_DEFAULTS.SMTP_HOST);
  const missing = [
    !host && "SMTP_HOST",
    !appOrigin && "APP_ORIGIN",
    production && !e.DATABASE_URL && "DATABASE_URL",
    production && !e.FILE_STORAGE_DIR && "FILE_STORAGE_DIR",
  ].filter(Boolean);
  if (!host || !appOrigin || missing.length > 0) {
    throw new Error(`invalid environment: ${missing.join(", ")} required in production`);
  }
  return {
    ...base,
    appOrigin,
    smtp: {
      host,
      port: e.SMTP_PORT ?? (production ? PRODUCTION_SMTP_PORT : DEV_DEFAULTS.SMTP_PORT),
      user: e.SMTP_USER,
      pass: e.SMTP_PASS,
      from: e.SMTP_FROM,
    },
  };
}
